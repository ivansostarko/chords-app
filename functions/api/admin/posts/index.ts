import type { PostInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, intParam, json, readJson } from '../../../../server/http';
import { createPost, listPosts, type PostQuery } from '../../../../server/repo';
import { validatePost } from '../../../../server/validate';

/** GET /api/admin/posts?q=&status=all|draft|published&artist=&sort=&page= */
export const onRequestGet: Handler = handle(async ({ env, request }) => {
  const sp = new URL(request.url).searchParams;
  const status = (sp.get('status') || 'all') as PostQuery['status'];
  const sort = sp.get('sort') as PostQuery['sort'];
  const allowedSorts: NonNullable<PostQuery['sort']>[] = [
    'recent',
    'updated',
    'updated_asc',
    'title',
    'title_desc',
    'artist',
    'artist_desc',
    'status',
    'status_desc',
    'popular',
    'popular_asc',
  ];
  return json(
    await listPosts(env.DB, {
      status: status && ['all', 'draft', 'published'].includes(status) ? status : 'all',
      artist: sp.get('artist')?.slice(0, 120) || undefined,
      q: sp.get('q')?.slice(0, 100) || undefined,
      sort: sort && allowedSorts.includes(sort) ? sort : 'updated',
      page: intParam(sp.get('page'), 1, 1, 10_000),
      pageSize: intParam(sp.get('pageSize'), 25, 1, 100),
    }),
  );
});

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const input = validatePost(await readJson<PostInput>(request));
  return json(await createPost(env.DB, input), { status: 201 });
});
