import { build } from 'vite';

const validTargets = new Set(['admin', 'driver', 'passenger']);
const siteName = (process.env.SITE_NAME || '').toLowerCase();
const inferredTarget = siteName === 'admenachem-il' ? 'admin' : '';
const target = String(process.env.NETLIFY_APP_TARGET || inferredTarget).toLowerCase();

if (!validTargets.has(target)) {
  throw new Error(
    `Set NETLIFY_APP_TARGET to admin, driver, or passenger for this Netlify site (SITE_NAME=${siteName || 'local'}).`
  );
}

console.info(`[Netlify] Building ${target} app for SITE_NAME=${siteName || 'local'}`);
await build({ mode: target, build: { outDir: 'dist', emptyOutDir: true } });
