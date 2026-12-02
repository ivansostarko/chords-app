import type { Handler } from '../../../../../server/env';
import { handle, idParam, intParam, json } from '../../../../../server/http';
import { listSongComments } from '../../../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env, params, request }) => {
  const search = new URL(request.url).searchParams;
  return json(
    await listSongComments(
      env.DB,
      idParam(params.id),
      intParam(search.get('page'), 1, 1, 10_000),
      intParam(search.get('pageSize'), 25, 1, 100),
    ),
  );
});
