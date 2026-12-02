import type { AlbumInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, json, readJson } from '../../../../server/http';
import { createAlbum, listAlbums } from '../../../../server/repo';
import { validateAlbum } from '../../../../server/validate';

export const onRequestGet: Handler = handle(async ({ env }) => json(await listAlbums(env.DB, true)));

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const album = validateAlbum(await readJson<AlbumInput>(request));
  return json(await createAlbum(env.DB, album), { status: 201 });
});
