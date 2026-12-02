import type { AlbumInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, idParam, json, readJson } from '../../../../server/http';
import { deleteAlbum, updateAlbum } from '../../../../server/repo';
import { validateAlbum } from '../../../../server/validate';

export const onRequestPut: Handler = handle(async ({ env, params, request }) => {
  const album = validateAlbum(await readJson<AlbumInput>(request));
  return json(await updateAlbum(env.DB, idParam(params.id), album));
});

export const onRequestDelete: Handler = handle(async ({ env, params }) => {
  await deleteAlbum(env.DB, idParam(params.id));
  return new Response(null, { status: 204 });
});
