// Copies alphaTab runtime assets (UMD bundle, music font, soundfont) into public/vendor
// so they are served from our own origin. Runs automatically before `dev` and `build`.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/@coderline/alphatab/dist');
const out = join(root, 'public/vendor/alphatab');

if (!existsSync(src)) {
  console.error('alphaTab not found — run `npm install` first.');
  process.exit(1);
}
mkdirSync(join(out, 'soundfont'), { recursive: true });
cpSync(join(src, 'alphaTab.min.js'), join(out, 'alphaTab.min.js'));
cpSync(join(src, 'font'), join(out, 'font'), { recursive: true });
cpSync(join(src, 'soundfont/sonivox.sf2'), join(out, 'soundfont/sonivox.sf2'));
cpSync(join(src, 'soundfont/LICENSE'), join(out, 'soundfont/LICENSE'));
console.log('✓ alphaTab assets copied to public/vendor/alphatab');
