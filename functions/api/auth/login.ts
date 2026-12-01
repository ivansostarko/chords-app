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

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const ip = clientIp(request);
  await assertNotRateLimited(env, ip);
  const body = await readJson<{ username?: unknown; password?: unknown }>(request);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) throw new HttpError(400, 'Username and password are required');

  if (!(await checkCredentials(env, username, password))) {
    await recordFailure(env, ip);
    throw new HttpError(401, 'Invalid username or password');
  }
  await clearFailures(env, ip);
  const { token, maxAge } = await createSessionToken(env, username);
  return json({ username }, { headers: { 'set-cookie': sessionCookie(request, token, maxAge) } });
});
