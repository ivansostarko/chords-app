import type { Handler } from '../../../server/env';
import { HttpError, handle, publicJson } from '../../../server/http';
import { getPublicAlbum } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  const album = await getPublicAlbum(env.DB, String(params.slug));
  if (!album) throw new HttpError(404, 'Album not found');
  return publicJson(album, 120);
});
