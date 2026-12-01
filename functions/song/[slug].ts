import { siteInfo, type Handler } from '../../server/env';
import { getPostBySlug } from '../../server/repo';
import { rewriteShell } from '../../server/seo';

/**
 * Server-side enhancement for song pages: serves the SPA shell with proper
 * <title>, meta/OG tags, JSON-LD, a no-JS lyrics fallback and preloaded JSON
 * (so the client renders instantly without a second API call).
 */
export const onRequestGet: Handler = async ({ env, request, params }) => {
  const shell = await env.ASSETS.fetch(new URL('/', request.url));
  try {
    const post = await getPostBySlug(env.DB, String(params.slug));
    if (!post) {
      return new Response(shell.body, { status: 404, headers: shell.headers });
    }
    const res = rewriteShell(shell, siteInfo(env, request), post);
    const out = new Response(res.body, res);
    out.headers.set('cache-control', 'public, max-age=60, s-maxage=300');
    return out;
  } catch (err) {
    console.error('song SSR failed', err);
    return shell;
  }
};
