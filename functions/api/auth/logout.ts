import { clearSessionCookie } from '../../../server/auth';
import type { Handler } from '../../../server/env';
import { json } from '../../../server/http';

export const onRequestPost: Handler = async ({ request }) =>
  json({ ok: true }, { headers: { 'set-cookie': clearSessionCookie(request) } });
