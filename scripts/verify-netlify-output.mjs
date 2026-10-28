import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const hasFiles = path => existsSync(path) && readdirSync(path).some(entry => entry);

export function verifyNetlifyOutput(outputDirectory, target) {
  const output = resolve(outputDirectory);
  const indexFile = resolve(output, 'index.html');
  const assetsDirectory = resolve(output, 'assets');
  if (!existsSync(indexFile)) throw new Error(`Missing Netlify entrypoint: ${indexFile}`);
  if (!hasFiles(assetsDirectory)) throw new Error(`Missing built assets: ${assetsDirectory}`);
  const indexHtml = readFileSync(indexFile, 'utf8');
  const expectedEntry = new RegExp(`<script[^>]+src=["']/?assets/${target}-[^"']+\\.js["']`);
  if (!expectedEntry.test(indexHtml)) throw new Error(`The Netlify output does not contain the ${target} app entry bundle.`);

  const redirectsFile = resolve(output, '_redirects');
  if (!existsSync(redirectsFile) || !/^\s*\/\*\s+\/index\.html\s+200\s*$/m.test(readFileSync(redirectsFile, 'utf8'))) {
    throw new Error(`Missing Netlify SPA fallback: ${redirectsFile}`);
  }

  const headersFile = resolve(output, '_headers');
  if (!existsSync(headersFile) || !/^\s*\/assets\/\*\s*[\r\n]+\s*Cache-Control:\s*public,\s*max-age=31536000,\s*immutable\s*$/m.test(readFileSync(headersFile, 'utf8'))) {
    throw new Error(`Missing Netlify asset caching rules: ${headersFile}`);
  }

  if (target === 'admin') {
    const driverHtml = resolve(output, 'driver.html');
    const driverAssets = resolve(output, 'driver-app', 'assets');
    if (!existsSync(driverHtml)) throw new Error(`Missing admin driver portal entrypoint: ${driverHtml}`);
    if (!hasFiles(driverAssets)) throw new Error(`Missing admin driver portal assets: ${driverAssets}`);
    if (!/src=["']\/driver-app\/assets\/driver-[^"']+\.js["']/.test(readFileSync(driverHtml, 'utf8'))) {
      throw new Error('The admin driver portal entrypoint does not reference its published driver app bundle.');
    }
  }

  return { target, output };
}
