import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyNetlifyOutput } from './verify-netlify-output.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(root, 'dist');
const targets = ['passenger', 'driver', 'admin'];

for (const target of targets) {
  const folder = resolve(dist, target);
  verifyNetlifyOutput(folder, target);
}

const rootFiles = existsSync(dist)
  ? readdirSync(dist, { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)
  : [];
if (rootFiles.length) {
  throw new Error(`Stale files found in dist root: ${rootFiles.join(', ')}`);
}

console.info(`Release verified: ${targets.map(target => `dist/${target}`).join(', ')}`);
