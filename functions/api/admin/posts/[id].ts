import type { PostInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { HttpError, handle, idParam, json, readJson } from '../../../../server/http';
import { deletePost, getPostById, updatePost } from '../../../../server/repo';
import { validatePost } from '../../../../server/validate';

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  const post = await getPostById(env.DB, idParam(params.id));
  if (!post) throw new HttpError(404, 'Post not found');
  return json(post);
});

export const onRequestPut: Handler = handle(async ({ env, request, params }) => {
  const input = validatePost(await readJson<PostInput>(request));
  return json(await updatePost(env.DB, idParam(params.id), input));
});

export const onRequestDelete: Handler = handle(async ({ env, params }) => {
  await deletePost(env.DB, idParam(params.id));
  return new Response(null, { status: 204 });
});
