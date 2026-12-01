// Usage: npm run hash-password -- "my strong password"
// Prints a PBKDF2-SHA256 hash for ADMIN_PASSWORD_HASH (same algorithm the API verifies).
import { webcrypto as crypto } from 'node:crypto';

const password = process.argv[2];
if (!password || password.length < 10) {
  console.error('Usage: npm run hash-password -- "<password of at least 10 characters>"');
  process.exit(1);
}
const ITERATIONS = 100_000; // Cloudflare Workers caps PBKDF2 at 100k iterations
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
const b64 = (u8) => Buffer.from(u8).toString('base64url');
// ":" separators — "$" would be mangled by dotenv variable expansion in .env files.
console.log(`pbkdf2:${ITERATIONS}:${b64(salt)}:${b64(new Uint8Array(bits))}`);
