import type { SetlistInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, idParam, json, readJson } from '../../../../server/http';
import { deleteSetlist, getAdminSetlist, updateSetlist } from '../../../../server/repo';
import { validateSetlist } from '../../../../server/validate';

export const onRequestGet: Handler = handle(async ({ env, params }) => json(await getAdminSetlist(env.DB, idParam(params.id))));

export const onRequestPut: Handler = handle(async ({ env, request, params }) => {
  const input = validateSetlist(await readJson<SetlistInput>(request));
  return json(await updateSetlist(env.DB, idParam(params.id), input));
});

export const onRequestDelete: Handler = handle(async ({ env, params }) => {
  await deleteSetlist(env.DB, idParam(params.id));
  return new Response(null, { status: 204 });
});
