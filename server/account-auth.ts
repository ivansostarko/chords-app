import type { Env } from './env';
import { HttpError } from './http';

export const ACCOUNT_COOKIE = 'chords_account';
const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

async function key(env: Env): Promise<CryptoKey | null> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return null;
  return crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function createAccountToken(env: Env, accountId: string): Promise<{ token: string; maxAge: number }> {
  const hmac = await key(env);
  if (!hmac) throw new HttpError(500, 'SESSION_SECRET is missing or shorter than 32 characters. See .env.example.');
  const maxAge = Math.round((Number(env.SESSION_TTL_HOURS) || 168) * 3600);
  const payload = b64url(
    enc.encode(JSON.stringify({ kind: 'account', id: accountId, exp: Math.floor(Date.now() / 1000) + maxAge })),
  );
  const signature = await crypto.subtle.sign('HMAC', hmac, enc.encode(payload));
  return { token: `${payload}.${b64url(new Uint8Array(signature))}`, maxAge };
}

export async function verifyAccountToken(env: Env, token: string | null): Promise<{ id: string } | null> {
  if (!token) return null;
  const hmac = await key(env);
  if (!hmac) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  try {
    const valid = await crypto.subtle.verify('HMAC', hmac, fromB64url(signature), enc.encode(payload));
    if (!valid) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as {
      kind?: string;
      id?: string;
      exp?: number;
    };
    if (data.kind !== 'account' || !data.id || typeof data.exp !== 'number' || data.exp < Date.now() / 1000) return null;
    return { id: data.id };
  } catch {
    return null;
  }
}

export function accountCookie(request: Request, token: string, maxAge: number): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${ACCOUNT_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function clearAccountCookie(request: Request): string {
  return accountCookie(request, '', 0);
}
