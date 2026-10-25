import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(root, 'dist');
const targets = ['passenger', 'driver', 'admin'];

for (const target of targets) {
  const folder = resolve(dist, target);
  if (!existsSync(resolve(folder, 'index.html'))) {
    throw new Error(`Missing release entrypoint: dist/${target}/index.html`);
  }
  if (!existsSync(resolve(folder, 'assets'))) {
    throw new Error(`Missing release assets: dist/${target}/assets`);
  }
  const redirectsFile = resolve(folder, '_redirects');
  if (!existsSync(redirectsFile) || !/^\s*\/\*\s+\/index\.html\s+200\s*$/m.test(readFileSync(redirectsFile, 'utf8'))) {
    throw new Error(`Missing Netlify SPA fallback: dist/${target}/_redirects`);
  }
  const headersFile = resolve(folder, '_headers');
  if (!existsSync(headersFile) || !/^\s*\/assets\/\*\s*[\r\n]+\s*Cache-Control:\s*public,\s*max-age=31536000,\s*immutable\s*$/m.test(readFileSync(headersFile, 'utf8'))) {
    throw new Error(`Missing Netlify asset caching rules: dist/${target}/_headers`);
  }
}

const rootFiles = existsSync(dist)
  ? readdirSync(dist, { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)
  : [];
if (rootFiles.length) {
  throw new Error(`Stale files found in dist root: ${rootFiles.join(', ')}`);
}

console.info(`Release verified: ${targets.map(target => `dist/${target}`).join(', ')}`);
