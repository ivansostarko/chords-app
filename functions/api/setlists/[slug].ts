import type { Handler } from '../../../server/env';
import { HttpError, handle, publicJson } from '../../../server/http';
import { getPublicSetlist } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  const setlist = await getPublicSetlist(env.DB, String(params.slug));
  if (!setlist) throw new HttpError(404, 'Setlist not found');
  return publicJson(setlist, 120);
});
