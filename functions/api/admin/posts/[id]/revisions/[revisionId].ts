import type { Handler } from '../../../../../../server/env';
import { handle, idParam, json } from '../../../../../../server/http';
import { getPostRevision, updatePost } from '../../../../../../server/repo';
import { validatePost } from '../../../../../../server/validate';

export const onRequestPost: Handler = handle(async ({ env, params }) => {
  const postId = idParam(params.id);
  const revision = await getPostRevision(env.DB, postId, idParam(params.revisionId));
  return json(await updatePost(env.DB, postId, validatePost(revision)));
});
