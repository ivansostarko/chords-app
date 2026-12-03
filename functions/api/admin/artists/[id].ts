import type { ArtistInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, idParam, json, readJson } from '../../../../server/http';
import { deleteArtist, updateArtist } from '../../../../server/repo';
import { validateArtist } from '../../../../server/validate';

export const onRequestPut: Handler = handle(async ({ env, params, request }) => {
  const artist = validateArtist(await readJson<ArtistInput>(request));
  return json(await updateArtist(env.DB, idParam(params.id), artist.name, artist.image_key));
});

export const onRequestDelete: Handler = handle(async ({ env, params }) => {
  await deleteArtist(env.DB, idParam(params.id));
  return new Response(null, { status: 204 });
});
