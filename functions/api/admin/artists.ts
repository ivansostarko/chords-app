import type { ArtistInput } from '../../../shared/types';
import type { Handler } from '../../../server/env';
import { handle, json, readJson } from '../../../server/http';
import { createArtist, listArtists } from '../../../server/repo';
import { validateArtist } from '../../../server/validate';

export const onRequestGet: Handler = handle(async ({ env }) => json(await listArtists(env.DB, true)));

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const artist = validateArtist(await readJson<ArtistInput>(request));
  return json(await createArtist(env.DB, artist.name, artist.image_key ?? ''), { status: 201 });
});
