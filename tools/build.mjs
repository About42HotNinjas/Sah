// Zgradi aplikacijo v docs/, od koder jo objavi GitHub Pages.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
rmSync('docs', { recursive: true, force: true }); mkdirSync('docs/data', { recursive: true });
await build({ entryPoints: { app: 'src/main.js' }, bundle: true, minify: true, format: 'esm', target: 'es2022', outdir: 'docs' });
await build({ entryPoints: { app: 'src/style.css' }, bundle: true, minify: true, outdir: 'docs', loader: { '.woff2': 'dataurl', '.svg': 'dataurl' } });
cpSync('public', 'docs', { recursive: true }); cpSync('src/index.html', 'docs/index.html');
for (const f of ['puzzles', 'lib', 'tree', 'lessons', 'names']) cpSync(`data/${f}.json`, `docs/data/${f}.json`);
writeFileSync('docs/.nojekyll', '');
const all = readdirSync('docs', { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== '.nojekyll').map(f => (f.parentPath + '/' + f.name).replace('docs/', '')).sort();
const h = createHash('sha256'); for (const f of all) h.update(readFileSync('docs/' + f));
writeFileSync('docs/sw.js', readFileSync('src/sw.js', 'utf8').replace('__HASH__', h.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...all])));
console.log(all.length, 'datotek');
