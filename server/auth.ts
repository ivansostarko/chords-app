import type { Env } from './env';
import { HttpError } from './http';

/**
 * Stateless admin sessions: an HMAC-SHA256 signed cookie `chords_session`
 * containing {u: username, exp: unix seconds}. No session table needed.
 */
export const COOKIE_NAME = 'chords_session';
const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Constant-time comparison of two byte arrays. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function requireSecret(env: Env): string {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new HttpError(500, 'SESSION_SECRET is missing or shorter than 32 characters. See .env.example.');
  }
  return secret;
}

export async function createSessionToken(env: Env, username: string): Promise<{ token: string; maxAge: number }> {
  const hours = Number(env.SESSION_TTL_HOURS) || 168;
  const maxAge = Math.round(hours * 3600);
  const payload = b64url(enc.encode(JSON.stringify({ u: username, exp: Math.floor(Date.now() / 1000) + maxAge })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(requireSecret(env)), enc.encode(payload));
  return { token: `${payload}.${b64url(sig)}`, maxAge };
}

export async function verifySessionToken(env: Env, token: string | null): Promise<{ username: string } | null> {
  if (!token || !env.SESSION_SECRET) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(requireSecret(env)), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { u: string; exp: number };
    if (!data.u || typeof data.exp !== 'number' || data.exp < Date.now() / 1000) return null;
    return { username: data.u };
  } catch {
    return null;
  }
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function sessionCookie(request: Request, token: string, maxAge: number): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(request: Request): string {
  return sessionCookie(request, '', 0);
}

/** Verifies a password against `pbkdf2:iterations:salt:hash` (see scripts/hash-password.mjs). `$` separators are also accepted. */
export async function verifyPasswordHash(password: string, stored: string): Promise<boolean> {
  const [algo, iterStr, saltB64, hashB64] = stored.trim().split(/[:$]/);
  if (algo !== 'pbkdf2' || !iterStr || !saltB64 || !hashB64) return false;
  const iterations = Number(iterStr);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 100_000) return false;
  const expected = fromB64url(hashB64);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64url(saltB64), iterations },
    key,
    expected.length * 8,
  );
  return timingSafeEqual(new Uint8Array(bits), expected);
}

export async function checkCredentials(env: Env, username: string, password: string): Promise<boolean> {
  const expectedUser = env.ADMIN_USERNAME || 'admin';
  const userOk = timingSafeEqual(enc.encode(username), enc.encode(expectedUser));
  let passOk = false;
  if (env.ADMIN_PASSWORD_HASH) {
    passOk = await verifyPasswordHash(password, env.ADMIN_PASSWORD_HASH);
  } else if (env.ADMIN_PASSWORD) {
    passOk = timingSafeEqual(enc.encode(password), enc.encode(env.ADMIN_PASSWORD));
  } else {
    throw new HttpError(500, 'No admin password configured. Set ADMIN_PASSWORD_HASH (see README).');
  }
  return userOk && passOk;
}

/** Rejects cross-site state-changing requests (defence in depth on top of SameSite=Strict). */
export function assertSameOrigin(request: Request): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, 'Cross-origin request rejected');
}

// ── Login rate limiting (D1 backed) ───────────────────────────────────────────
const WINDOW_SECONDS = 15 * 60;
const MAX_FAILURES = 5;

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
}

export async function assertNotRateLimited(env: Env, ip: string): Promise<void> {
  const since = Math.floor(Date.now() / 1000) - WINDOW_SECONDS;
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND created_at > ?')
    .bind(ip, since)
    .first<{ n: number }>();
  if ((row?.n ?? 0) >= MAX_FAILURES) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
}

export async function recordFailure(env: Env, ip: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO login_attempts (ip, created_at) VALUES (?, ?)').bind(ip, now),
    env.DB.prepare('DELETE FROM login_attempts WHERE created_at < ?').bind(now - 86_400),
  ]);
}

export async function clearFailures(env: Env, ip: string): Promise<void> {
  await env.DB.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run();
}
