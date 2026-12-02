import type { Handler } from '../../../../../server/env';
import { HttpError, handle, idParam, json } from '../../../../../server/http';
import { getPostById, listPostRevisions } from '../../../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  const postId = idParam(params.id);
  if (!(await getPostById(env.DB, postId))) throw new HttpError(404, 'Post not found');
  return json(await listPostRevisions(env.DB, postId));
});
