import type { Handler } from '../../../server/env';
import { HttpError, handle, json } from '../../../server/http';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const FILE_TYPES: Record<string, { extension: string; signature: (bytes: Uint8Array) => boolean }> = {
  'image/jpeg': { extension: 'jpg', signature: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': {
    extension: 'png',
    signature: (b) => b.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v),
  },
  'image/webp': {
    extension: 'webp',
    signature: (b) => b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP',
  },
  'image/avif': {
    extension: 'avif',
    signature: (b) =>
      b.length >= 12 &&
      String.fromCharCode(...b.slice(4, 8)) === 'ftyp' &&
      ['avif', 'avis'].includes(String.fromCharCode(...b.slice(8, 12))),
  },
};

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  if (!env.ALBUM_ART) throw new HttpError(500, 'Album art storage is not configured');
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data;')) {
    throw new HttpError(415, 'Expected multipart form data');
  }
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE_SIZE + 65_536) {
    throw new HttpError(413, 'Image must be 5 MB or smaller');
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch (err) {
    if (err instanceof TypeError) throw new HttpError(422, 'Invalid multipart form data');
    throw err;
  }
  const file = form.get('file');
  if (!(file instanceof File)) throw new HttpError(422, 'Choose an image file');
  if (file.size < 1 || file.size > MAX_FILE_SIZE) throw new HttpError(413, 'Image must be 5 MB or smaller');
  const type = FILE_TYPES[file.type];
  if (!type) throw new HttpError(415, 'Use a JPEG, PNG, WebP, or AVIF image');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!type.signature(bytes)) throw new HttpError(415, 'Image content does not match its file type');

  const key = `${crypto.randomUUID()}.${type.extension}`;
  await env.ALBUM_ART.put(key, bytes, {
    httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return json({ key, url: `/media/${key}` }, { status: 201 });
});
