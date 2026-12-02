import {
  assertNotRateLimited,
  checkCredentials,
  clearFailures,
  clientIp,
  createSessionToken,
  recordFailure,
  sessionCookie,
} from '../../../server/auth';
import type { Handler } from '../../../server/env';
import { HttpError, handle, json, readJson } from '../../../server/http';
import { verifyTurnstile } from '../../../server/turnstile';

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const ip = clientIp(request);
  await assertNotRateLimited(env, ip);
  const body = await readJson<{ username?: unknown; password?: unknown; turnstile_token?: unknown }>(request);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) throw new HttpError(400, 'Username and password are required');

  const siteKey = env.TURNSTILE_SITE_KEY?.trim() ?? '';
  const secretKey = env.TURNSTILE_SECRET_KEY?.trim() ?? '';
  if (Boolean(siteKey) !== Boolean(secretKey)) {
    throw new HttpError(503, 'Turnstile is misconfigured. Configure both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY.');
  }
  if (siteKey) {
    const token = typeof body.turnstile_token === 'string' ? body.turnstile_token.trim() : '';
    if (
      !token ||
      token.length > 2048 ||
      !(await verifyTurnstile(token, secretKey, ip, new URL(request.url).hostname))
    ) {
      await recordFailure(env, ip);
      throw new HttpError(403, 'Security verification failed. Complete the challenge and try again.');
    }
  }

  if (!(await checkCredentials(env, username, password))) {
    await recordFailure(env, ip);
    throw new HttpError(401, 'Invalid username or password');
  }
  await clearFailures(env, ip);
  const { token, maxAge } = await createSessionToken(env, username);
  return json({ username }, { headers: { 'set-cookie': sessionCookie(request, token, maxAge) } });
});
