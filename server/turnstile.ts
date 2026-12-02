import { HttpError } from './http';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export async function verifyTurnstile(
  token: string,
  secret: string,
  ip: string,
  hostname: string,
  action = 'admin_login',
): Promise<boolean> {
  let response: Response;
  try {
    response = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: ip,
      }),
    });
  } catch {
    throw new HttpError(502, 'Security verification is temporarily unavailable. Please try again.');
  }
  if (!response.ok) {
    throw new HttpError(502, 'Security verification is temporarily unavailable. Please try again.');
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new HttpError(502, 'Security verification is temporarily unavailable. Please try again.');
  }
  if (!result || typeof result !== 'object') {
    throw new HttpError(502, 'Security verification is temporarily unavailable. Please try again.');
  }

  const data = result as Record<string, unknown>;
  return data.success === true && data.hostname === hostname && data.action === action;
}
