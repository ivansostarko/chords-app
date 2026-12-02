import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyTurnstile } from '../server/turnstile';

afterEach(() => vi.unstubAllGlobals());

describe('verifyTurnstile', () => {
  it('sends the token and request IP, and validates success, hostname, and action', async () => {
    let sent: { input: RequestInfo | URL; init?: RequestInit } | undefined;
    const mockFetch: typeof fetch = async (input, init) => {
      sent = { input, init };
      return Response.json({ success: true, hostname: 'example.com', action: 'admin_login' });
    };
    vi.stubGlobal('fetch', mockFetch);

    await expect(verifyTurnstile('challenge-token', 'secret-key', '203.0.113.8', 'example.com')).resolves.toBe(true);
    expect(sent?.input).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(sent?.init?.method).toBe('POST');
    const requestBody = sent?.init?.body;
    expect(requestBody).toBeInstanceOf(URLSearchParams);
    if (!(requestBody instanceof URLSearchParams)) throw new Error('Expected URL-encoded request body');
    expect(requestBody.get('secret')).toBe('secret-key');
    expect(requestBody.get('response')).toBe('challenge-token');
    expect(requestBody.get('remoteip')).toBe('203.0.113.8');
  });

  it('rejects a token for the wrong hostname or action', async () => {
    vi.stubGlobal(
      'fetch',
      async () => Response.json({ success: true, hostname: 'other.example', action: 'admin_login' }),
    );
    await expect(verifyTurnstile('token', 'secret', 'local', 'example.com')).resolves.toBe(false);

    vi.stubGlobal(
      'fetch',
      async () => Response.json({ success: true, hostname: 'example.com', action: 'other_action' }),
    );
    await expect(verifyTurnstile('token', 'secret', 'local', 'example.com')).resolves.toBe(false);
  });

  it('accepts a configured comment action', async () => {
    vi.stubGlobal(
      'fetch',
      async () => Response.json({ success: true, hostname: 'example.com', action: 'song_comment' }),
    );
    await expect(verifyTurnstile('token', 'secret', 'local', 'example.com', 'song_comment')).resolves.toBe(true);
  });

  it('reports an upstream failure explicitly', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
    await expect(verifyTurnstile('token', 'secret', 'local', 'example.com')).rejects.toMatchObject({
      status: 502,
      message: 'Security verification is temporarily unavailable. Please try again.',
    });
  });
});
