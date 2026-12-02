import type { Handler } from '../../../../../../server/env';
import { handle, idParam, json, readJson } from '../../../../../../server/http';
import { deleteSongComment, updateSongComment } from '../../../../../../server/repo';
import { validateSongComment } from '../../../../../../server/validate';

export const onRequestPut: Handler = handle(async ({ env, params, request }) => {
  const { nickname, content } = validateSongComment(await readJson<unknown>(request));
  return json(
    await updateSongComment(env.DB, idParam(params.id), idParam(params.commentId), nickname, content),
  );
});

export const onRequestDelete: Handler = handle(async ({ env, params }) => {
  await deleteSongComment(env.DB, idParam(params.id), idParam(params.commentId));
  return new Response(null, { status: 204 });
});
