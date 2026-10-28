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

  if (target === 'passenger') {
    const sitemapFile = resolve(output, 'sitemap.xml');
    const robotsFile = resolve(output, 'robots.txt');
    const manifestFile = resolve(output, 'manifest.webmanifest');
    const sitemap = existsSync(sitemapFile) ? readFileSync(sitemapFile, 'utf8') : '';
    const robots = existsSync(robotsFile) ? readFileSync(robotsFile, 'utf8') : '';
    const headerRules = readFileSync(headersFile, 'utf8');
    const rootHtml = indexHtml;
    const canonicalBase = 'https://taxi-pro-il.netlify.app';
    if (!sitemap || !robots) throw new Error('Passenger output must include generated sitemap.xml and robots.txt.');
    if (!existsSync(manifestFile)) throw new Error('Passenger output must include the generated PWA manifest.');
    if (!sitemap.includes('<urlset') || !sitemap.includes(`${canonicalBase}/`)) {
      throw new Error('Passenger sitemap must use the configured canonical domain.');
    }
    if (!robots.includes('Sitemap: https://taxi-pro-il.netlify.app/sitemap.xml')) {
      throw new Error('Passenger robots.txt must point to the generated sitemap.');
    }
    if (!rootHtml.includes('TAXIPRO — תכנון והזמנת נסיעה') || !rootHtml.includes('rel="canonical"')) {
      throw new Error('Passenger root HTML must contain crawlable content and a canonical URL.');
    }
    if (!rootHtml.includes('/branding/favicon.ico')
      || !rootHtml.includes('/branding/apple-touch-icon-180.png')
      || !rootHtml.includes('/branding/taxipro-og-image.png')
      || !rootHtml.includes('/branding/taxipro-logo-flat.svg')) {
      throw new Error('Passenger HTML must reference the supplied TAXIPRO favicon, logo, and social image.');
    }
    const brandingFiles = [
      'favicon.ico', 'favicon-32.png', 'apple-touch-icon-180.png',
      'icon-192.png', 'icon-512.png', 'taxipro-icon.svg',
      'taxipro-logo-flat.svg', 'taxipro-og-image.png'
    ];
    for (const file of brandingFiles) {
      if (!existsSync(resolve(output, 'branding', file))) {
        throw new Error(`Missing TAXIPRO branding asset: ${file}`);
      }
    }
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
    for (const icon of manifest.icons || []) {
      const iconPath = String(icon.src || '').replace(/^\/+/, '');
      if (!iconPath.startsWith('branding/') || !existsSync(resolve(output, iconPath))) {
        throw new Error(`Passenger PWA manifest references a missing or non-branded icon: ${icon.src}`);
      }
    }
    const rootCanonical = rootHtml.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/);
    if (rootCanonical?.[1] !== `${canonicalBase}/`) {
      throw new Error('Passenger root canonical URL does not match the configured domain.');
    }

    const sitemapRoutes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, sitemapUrl]) => {
      const parsedUrl = new URL(sitemapUrl);
      if (parsedUrl.origin !== canonicalBase || parsedUrl.search || parsedUrl.hash) {
        throw new Error(`Passenger sitemap contains a non-canonical URL: ${sitemapUrl}`);
      }
      return parsedUrl.pathname;
    });
    if (!sitemapRoutes.length) throw new Error('Passenger sitemap contains no canonical URLs.');
    for (const route of sitemapRoutes) {
      const pageFile = route === '/' ? indexFile : resolve(output, route.slice(1), 'index.html');
      if (!existsSync(pageFile)) throw new Error(`Passenger sitemap points to a missing pre-rendered route: ${route}`);
      const pageHtml = readFileSync(pageFile, 'utf8');
      const canonical = pageHtml.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/)?.[1];
      const expectedCanonical = `${canonicalBase}${route === '/' ? '/' : route}`;
      if (canonical !== expectedCanonical) {
        throw new Error(`Passenger route has an invalid canonical URL: ${route}`);
      }
      if (/taxipro\.co\.il|taxipro-il\.netlify\.app/i.test(pageHtml)) {
        throw new Error(`Pre-rendered passenger route contains a non-canonical domain: ${route}`);
      }
    }

    for (const route of ['/about', '/services', '/compare', '/faq', '/blog']) {
      const pageFile = resolve(output, route.slice(1), 'index.html');
      if (!existsSync(pageFile)) throw new Error(`Missing pre-rendered passenger route: ${route}`);
      const pageHtml = readFileSync(pageFile, 'utf8');
      if (!pageHtml.includes('rel="canonical"') || !pageHtml.includes('id="root"')) {
        throw new Error(`Pre-rendered passenger route is missing SEO metadata or rendered content: ${route}`);
      }
    }
    for (const route of [
      '/order', '/order/*', '/order-taxi', '/track-order', '/track-order/*',
      '/profile', '/profile/*', '/rate-ride', '/ride/*', '/smart-preview', '/privacy-policy'
    ]) {
      const noindexRule = new RegExp(`^${route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[\\r\\n]+\\s*X-Robots-Tag:\\s*noindex,\\s*nofollow\\s*$`, 'm');
      if (!noindexRule.test(headerRules)) throw new Error(`Missing noindex response header for passenger route: ${route}`);
    }
    if (/\/privacy-policy(?:<|\/)/i.test(sitemap)) {
      throw new Error('The draft privacy policy must not be included in the passenger sitemap.');
    }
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
