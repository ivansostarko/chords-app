// Usage: npm run hash-password -- "my strong password"
// Prints an Argon2id hash for ADMIN_PASSWORD_HASH (same algorithm the API verifies).
import { argon2id } from 'argon2-wasm-edge';
import { webcrypto as crypto } from 'node:crypto';

const password = process.argv[2];
if (!password || password.length < 10) {
  console.error('Usage: npm run hash-password -- "<password of at least 10 characters>"');
  process.exit(1);
}
const MEMORY_SIZE = 19_456;
const ITERATIONS = 2;
const PARALLELISM = 1;
const HASH_LENGTH = 32;
const salt = crypto.getRandomValues(new Uint8Array(16));
const hash = await argon2id({
  password,
  salt,
  parallelism: PARALLELISM,
  iterations: ITERATIONS,
  memorySize: MEMORY_SIZE,
  hashLength: HASH_LENGTH,
  outputType: 'binary',
});
const b64 = (u8) => Buffer.from(u8).toString('base64url');
console.log(`argon2id:${MEMORY_SIZE}:${ITERATIONS}:${PARALLELISM}:${b64(salt)}:${b64(hash)}`);
