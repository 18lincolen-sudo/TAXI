import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { resolveNetlifyTarget } from './netlify-target.mjs';
import { verifyNetlifyOutput } from './verify-netlify-output.mjs';
import { prerenderPassenger } from './prerender-passenger.mjs';

const siteName = process.env.SITE_NAME || '';
const target = resolveNetlifyTarget({
  siteName,
  configuredTarget: process.env.NETLIFY_APP_TARGET || ''
});

console.info(`[Netlify] Building ${target} app for SITE_NAME=${siteName || 'local'}`);
await build({ mode: target, build: { outDir: 'dist', emptyOutDir: true } });

if (target === 'passenger') {
  const result = await prerenderPassenger(resolve('dist'));
  console.info(`[Netlify] Pre-rendered ${result.pages} passenger content pages and generated sitemap.xml`);
}

if (target === 'admin') {
  const driverOutput = resolve('dist', 'driver-app');
  process.env.TAXI_DISABLE_PWA = 'true';
  await build({
    mode: 'driver',
    base: '/driver-app/',
    build: { outDir: driverOutput, emptyOutDir: true }
  });
  mkdirSync(resolve('dist'), { recursive: true });
  copyFileSync(resolve(driverOutput, 'index.html'), resolve('dist', 'driver.html'));
  delete process.env.TAXI_DISABLE_PWA;
  console.info('[Netlify] Added the driver portal at /driver.html');
}

verifyNetlifyOutput(resolve('dist'), target);
console.info(`[Netlify] Verified manual upload directory: dist${target === 'admin' ? ' (including driver.html and driver-app/)' : ''}`);
