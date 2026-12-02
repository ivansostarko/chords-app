import type { Handler } from '../../server/env';
import { HttpError, handle } from '../../server/http';

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  if (!env.ALBUM_ART) throw new HttpError(500, 'Album art storage is not configured');
  const key = String(params.key);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/.test(key)) {
    throw new HttpError(404, 'Image not found');
  }
  const object = await env.ALBUM_ART.get(key);
  if (!object) throw new HttpError(404, 'Image not found');
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(object.body, { headers });
});
