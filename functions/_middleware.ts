import type { Handler } from '../server/env';
import { CONTENT_SECURITY_POLICY } from '../server/headers';
import { errorResponse } from '../server/http';

/** Applies security headers to every response produced by Functions. */
export const onRequest: Handler = async (ctx) => {
  let res: Response;
  try {
    res = await ctx.next();
  } catch (err) {
    res = errorResponse(err);
  }
  res = new Response(res.body, res);
  res.headers.set('x-content-type-options', 'nosniff');
  res.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  res.headers.set('x-frame-options', 'DENY');
  if (res.headers.get('content-type')?.includes('text/html')) {
    res.headers.set('content-security-policy', CONTENT_SECURITY_POLICY);
    if (new URL(ctx.request.url).pathname.startsWith('/admin')) {
      res.headers.set('x-robots-tag', 'noindex, nofollow');
    }
  }
  return res;
};
