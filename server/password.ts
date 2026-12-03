import { argon2id } from 'argon2-wasm-edge';

const MEMORY_SIZE = 19_456;
const ITERATIONS = 2;
const PARALLELISM = 1;
const SALT_LENGTH = 16;
const HASH_LENGTH = 32;
const HASH_PATTERN = /^argon2id:19456:2:1:([A-Za-z0-9_-]{22}):([A-Za-z0-9_-]{43})$/;

function fromB64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export async function verifyPasswordHash(password: string, stored: string): Promise<boolean> {
  const match = HASH_PATTERN.exec(stored.trim());
  if (!match) return false;

  const salt = fromB64url(match[1]);
  const expected = fromB64url(match[2]);
  if (salt.length !== SALT_LENGTH || expected.length !== HASH_LENGTH) return false;

  const actual = await argon2id({
    password,
    salt,
    parallelism: PARALLELISM,
    iterations: ITERATIONS,
    memorySize: MEMORY_SIZE,
    hashLength: HASH_LENGTH,
    outputType: 'binary',
  });
  return timingSafeEqual(actual, expected);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const hash = await argon2id({
    password,
    salt,
    parallelism: PARALLELISM,
    iterations: ITERATIONS,
    memorySize: MEMORY_SIZE,
    hashLength: HASH_LENGTH,
    outputType: 'binary',
  });
  const toB64url = (value: Uint8Array) => {
    let binary = '';
    for (const byte of value) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  return `argon2id:${MEMORY_SIZE}:${ITERATIONS}:${PARALLELISM}:${toB64url(salt)}:${toB64url(hash)}`;
}
