import type { PostInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, intParam, json, readJson } from '../../../../server/http';
import { createPost, listPosts, type PostQuery } from '../../../../server/repo';
import { validatePost } from '../../../../server/validate';

/** GET /api/admin/posts?q=&status=all|draft|published&category=<id|none>&sort=&page= */
export const onRequestGet: Handler = handle(async ({ env, request }) => {
  const sp = new URL(request.url).searchParams;
  const status = (sp.get('status') || 'all') as PostQuery['status'];
  const cat = sp.get('category');
  const sort = sp.get('sort') as PostQuery['sort'];
  return json(
    await listPosts(env.DB, {
      status: status && ['all', 'draft', 'published'].includes(status) ? status : 'all',
      categoryId: cat === 'none' ? 'none' : cat ? Number(cat) || undefined : undefined,
      q: sp.get('q')?.slice(0, 100) || undefined,
      sort: sort && ['recent', 'title', 'popular', 'updated'].includes(sort) ? sort : 'updated',
      page: intParam(sp.get('page'), 1, 1, 10_000),
      pageSize: intParam(sp.get('pageSize'), 25, 1, 100),
    }),
  );
});

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const input = validatePost(await readJson<PostInput>(request));
  return json(await createPost(env.DB, input), { status: 201 });
});
