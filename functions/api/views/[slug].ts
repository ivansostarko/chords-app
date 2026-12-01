import type { Handler } from '../../../server/env';
import { handle, json } from '../../../server/http';

/** POST /api/views/:slug — counts a view (client calls this once per browser session). */
export const onRequestPost: Handler = handle(async ({ env, params }) => {
  await env.DB.prepare("UPDATE posts SET views = views + 1 WHERE slug = ? AND status = 'published'")
    .bind(String(params.slug))
    .run();
  return json({ ok: true });
});
