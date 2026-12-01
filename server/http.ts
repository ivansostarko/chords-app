import type { ApiError } from '../shared/types';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, string>,
  ) {
    super(message);
  }
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  if (!headers.has('cache-control')) headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(data), { ...init, headers });
}

/** JSON for public, cacheable GET endpoints (short edge cache). */
export function publicJson(data: unknown, maxAge = 60): Response {
  return json(data, {
    headers: { 'cache-control': `public, max-age=${maxAge}, s-maxage=${maxAge * 5}, stale-while-revalidate=600` },
  });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    const body: ApiError = { error: err.message };
    if (err.details) body.details = err.details;
    return json(body, { status: err.status });
  }
  console.error('Unhandled error', err);
  return json({ error: 'Internal server error' } satisfies ApiError, { status: 500 });
}

export async function readJson<T>(request: Request): Promise<T> {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new HttpError(415, 'Expected application/json');
  const text = await request.text();
  if (text.length > 512_000) throw new HttpError(413, 'Payload too large (max 500 KB)');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

export function intParam(value: string | null, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? '', 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function idParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'Invalid id');
  return n;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function escapeXml(s: string): string {
  return escapeHtml(s);
}

/** Wraps a handler so thrown HttpErrors become JSON responses. */
export function handle<E, P extends string, D extends Record<string, unknown>>(
  fn: PagesFunction<E, P, D>,
): PagesFunction<E, P, D> {
  return async (ctx) => {
    try {
      return await fn(ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
