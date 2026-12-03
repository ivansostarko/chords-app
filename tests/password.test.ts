import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { hashPassword, timingSafeEqual, verifyPasswordHash } from '../server/password';

describe('Argon2id password hashes', () => {
  it('creates Argon2id hashes for personal accounts', async () => {
    const hash = await hashPassword('a suitably long account password');
    expect(hash).toMatch(/^argon2id:19456:2:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{43}$/);
    await expect(verifyPasswordHash('a suitably long account password', hash)).resolves.toBe(true);
  });

  it('generates hashes accepted by the verifier and rejects incorrect passwords', async () => {
    const password = 'correct horse battery staple';
    const hash = execFileSync(process.execPath, ['scripts/hash-password.mjs', password], { encoding: 'utf8' }).trim();

    expect(hash).toMatch(/^argon2id:19456:2:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{43}$/);
    await expect(verifyPasswordHash(password, hash)).resolves.toBe(true);
    await expect(verifyPasswordHash('incorrect password', hash)).resolves.toBe(false);
  });

  it('rejects legacy PBKDF2 and malformed hashes', async () => {
    await expect(verifyPasswordHash('password', 'pbkdf2:100000:salt:hash')).resolves.toBe(false);
    await expect(verifyPasswordHash('password', 'argon2id:999999:2:1:salt:hash')).resolves.toBe(false);
  });

  it('compares bytes without treating unequal lengths as equal', () => {
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1]))).toBe(false);
  });
});
