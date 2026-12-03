import { accountCookie, createAccountToken, clearAccountCookie } from '../../../server/account-auth';
import { assertNotRateLimited, clearFailures, clientIp, recordFailure } from '../../../server/auth';
import type { Handler } from '../../../server/env';
import { HttpError, handle, json, readJson } from '../../../server/http';
import { accountById, accountByIdWithPassword, accountByUsername, createAccount, deleteAccount } from '../../../server/repo';
import { hashPassword, verifyPasswordHash } from '../../../server/password';

export const onRequestGet: Handler = handle(async ({ data, env }) => {
  if (!data.account) throw new HttpError(401, 'Not signed in');
  const account = await accountById(env.DB, data.account.id);
  if (!account) throw new HttpError(401, 'Account no longer exists');
  return json({ username: account.username });
});

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const ip = clientIp(request);
  await assertNotRateLimited(env, ip);
  const parsed: unknown = await readJson<unknown>(request);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new HttpError(422, 'Invalid request');
  }
  const body = parsed as Record<string, unknown>;
  const action = body.action === 'register' ? 'register' : body.action === 'login' ? 'login' : '';
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!action) throw new HttpError(422, 'Choose register or login');
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(username)) {
    throw new HttpError(422, 'Username must be 3–32 letters, numbers, underscores, or hyphens');
  }
  if (password.length < 12 || password.length > 200) {
    throw new HttpError(422, 'Password must be between 12 and 200 characters');
  }

  let account: { id: string; username: string } | null;
  if (action === 'register') {
    try {
      account = await createAccount(env.DB, username, await hashPassword(password));
    } catch (error) {
      await recordFailure(env, ip);
      throw error;
    }
    await recordFailure(env, ip);
  } else {
    const stored = await accountByUsername(env.DB, username);
    if (!stored || !(await verifyPasswordHash(password, stored.password_hash))) {
      await recordFailure(env, ip);
      throw new HttpError(401, 'Invalid username or password');
    }
    account = { id: stored.id, username: stored.username };
    await clearFailures(env, ip);
  }
  const { token, maxAge } = await createAccountToken(env, account.id);
  return json({ username: account.username }, { status: action === 'register' ? 201 : 200, headers: {
    'set-cookie': accountCookie(request, token, maxAge),
  } });
});

export const onRequestDelete: Handler = handle(async ({ data, env, request }) => {
  if ((request.headers.get('content-type') ?? '').includes('application/json')) {
    if (!data.account) throw new HttpError(401, 'Not signed in');
    const parsed: unknown = await readJson<unknown>(request);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new HttpError(422, 'Invalid request');
    }
    const body = parsed as Record<string, unknown>;
    if (body.action !== 'delete') throw new HttpError(422, 'Invalid account action');
    const password = typeof body.password === 'string' ? body.password : '';
    const account = await accountByIdWithPassword(env.DB, data.account.id);
    if (!account || !(await verifyPasswordHash(password, account.password_hash))) {
      throw new HttpError(401, 'Password confirmation failed');
    }
    await deleteAccount(env.DB, data.account.id);
  }
  return json({ ok: true }, { headers: { 'set-cookie': clearAccountCookie(request) } });
});
