import { clientIp } from '../../../../server/auth';
import type { Handler } from '../../../../server/env';
import { HttpError, handle, json, readJson } from '../../../../server/http';
import {
  consumeFeedbackRateLimit,
  createSongComment,
  getPostBySlug,
  getSongFeedback,
  saveSongRating,
} from '../../../../server/repo';
import { validateSongComment, validateSongRating } from '../../../../server/validate';

const RATING_WINDOW_SECONDS = 60 * 60;
const COMMENT_WINDOW_SECONDS = 10 * 60;

async function hashIp(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  const post = await getPostBySlug(env.DB, String(params.slug));
  if (!post) throw new HttpError(404, 'Song not found');
  return json(await getSongFeedback(env.DB, post.id));
});

export const onRequestPost: Handler = handle(async ({ env, params, request }) => {
  const post = await getPostBySlug(env.DB, String(params.slug));
  if (!post) throw new HttpError(404, 'Song not found');

  const input: unknown = await readJson<unknown>(request);
  if (typeof input !== 'object' || input === null || !('type' in input)) {
    throw new HttpError(422, 'Validation failed', { type: 'Must be rating or comment' });
  }

  const ipHash = await hashIp(clientIp(request));
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (input.type === 'rating') {
    const { rating, voter_id } = validateSongRating(input);
    const allowed = await consumeFeedbackRateLimit(
      env.DB,
      ipHash,
      'rating',
      nowSeconds,
      RATING_WINDOW_SECONDS,
      5,
    );
    if (!allowed) throw new HttpError(429, 'Too many ratings. Please try again in an hour.');
    return json({ type: 'rating', rating: await saveSongRating(env.DB, post.id, voter_id, rating) });
  }

  if (input.type === 'comment') {
    const { nickname, content } = validateSongComment(input);
    const allowed = await consumeFeedbackRateLimit(
      env.DB,
      ipHash,
      'comment',
      nowSeconds,
      COMMENT_WINDOW_SECONDS,
      3,
    );
    if (!allowed) throw new HttpError(429, 'Too many comments. Please try again in 10 minutes.');
    const comment = await createSongComment(env.DB, post.id, nickname, content);
    const feedback = await getSongFeedback(env.DB, post.id);
    return json({ type: 'comment', comment, feedback }, { status: 201 });
  }

  throw new HttpError(422, 'Validation failed', { type: 'Must be rating or comment' });
});
