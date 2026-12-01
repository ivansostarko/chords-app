import type { Handler } from '../../../server/env';
import { HttpError, handle, publicJson } from '../../../server/http';
import { getPostBySlug } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  const post = await getPostBySlug(env.DB, String(params.slug));
  if (!post) throw new HttpError(404, 'Song not found');
  return publicJson(post, 60);
});
