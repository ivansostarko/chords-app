import { COOKIE_NAME, assertSameOrigin, getCookie, verifySessionToken } from '../../server/auth';
import type { Handler } from '../../server/env';
import { HttpError, errorResponse } from '../../server/http';

/**
 * - Rejects cross-origin writes.
 * - Requires a valid admin session for everything under /api/admin/*.
 */
export const onRequest: Handler = async (ctx) => {
  try {
    assertSameOrigin(ctx.request);
    const user = await verifySessionToken(ctx.env, getCookie(ctx.request, COOKIE_NAME));
    if (user) ctx.data.user = user;
    if (new URL(ctx.request.url).pathname.startsWith('/api/admin/') && !user) {
      throw new HttpError(401, 'Not authenticated');
    }
    return await ctx.next();
  } catch (err) {
    return errorResponse(err);
  }
};
