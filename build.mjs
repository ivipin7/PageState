// Builds the extension into dist/. The output stays readable, so anyone can compare it with the source.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
const shared = { bundle: true, target: 'chrome130', logLevel: 'warning', legalComments: 'none' };
await Promise.all([
  build({ ...shared, entryPoints: { page: 'src/page/start.ts', prepare: 'src/page/prepare.ts', trail: 'src/page/trail.ts' }, outdir: 'dist', format: 'iife' }),
  build({ ...shared, entryPoints: { background: 'src/background.ts', board: 'src/board/main.tsx' }, outdir: 'dist', format: 'esm', jsx: 'automatic', jsxImportSource: 'preact' }),
]);
cpSync('src/board/board.html', 'dist/board.html');
cpSync('src/board/board.css', 'dist/board.css');
cpSync('src/icons', 'dist/icons', { recursive: true });
cpSync('src/manifest.json', 'dist/manifest.json');
console.log('Built dist/');
