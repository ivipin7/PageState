// Builds the extension into dist/. The output stays readable, so anyone can compare it with the source.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
// The browser derives the extension's ID from this public key. The page script checks for exactly this ID.
manifest.key = readFileSync('src/public-key.txt', 'utf8').trim();
export const id = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32).replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
const shared = { bundle: true, target: 'chrome130', logLevel: 'warning', legalComments: 'none', define: { EXTENSION_ORIGIN: JSON.stringify(`chrome-extension://${id}`) } };
await Promise.all([
  build({ ...shared, entryPoints: { page: 'src/page/start.ts', prepare: 'src/page/prepare.ts' }, outdir: 'dist', format: 'iife' }),
  build({ ...shared, entryPoints: { background: 'src/background.ts', board: 'src/board/main.tsx' }, outdir: 'dist', format: 'esm', jsx: 'automatic', jsxImportSource: 'preact' }),
]);
cpSync('src/board/board.html', 'dist/board.html');
cpSync('src/board/board.css', 'dist/board.css');
cpSync('src/icons', 'dist/icons', { recursive: true });
writeFileSync('dist/manifest.json', JSON.stringify(manifest, null, 2));
console.log(`Built dist/ for ${id}`);
