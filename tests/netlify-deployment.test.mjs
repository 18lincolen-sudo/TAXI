import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { resolveNetlifyTarget } from '../scripts/netlify-target.mjs';
import { verifyNetlifyOutput } from '../scripts/verify-netlify-output.mjs';

test('Netlify sites resolve to their fixed app targets', () => {
  assert.equal(resolveNetlifyTarget({ siteName: 'taxi-pro-il' }), 'passenger');
  assert.equal(resolveNetlifyTarget({ siteName: 'taxipro-il' }), 'driver');
  assert.equal(resolveNetlifyTarget({ siteName: 'admenachem-il' }), 'admin');
  assert.equal(resolveNetlifyTarget({ configuredTarget: 'driver' }), 'driver');
});

test('unknown and conflicting Netlify site targets fail instead of guessing', () => {
  assert.throws(() => resolveNetlifyTarget({ siteName: 'unmapped-site' }), /Unknown Netlify SITE_NAME/);
  assert.throws(
    () => resolveNetlifyTarget({ siteName: 'taxi-pro-il', configuredTarget: 'driver' }),
    /conflicts with SITE_NAME/
  );
  assert.throws(() => resolveNetlifyTarget({ siteName: 'taxi-pro-il', configuredTarget: 'other' }), /Invalid NETLIFY_APP_TARGET/);
});

test('Netlify output validation requires app assets, SPA rules, and admin driver portal files', async () => {
  const output = await mkdtemp(path.join(os.tmpdir(), 'taxipro-netlify-'));
  try {
    await mkdir(path.join(output, 'assets'));
    await mkdir(path.join(output, 'branding'));
    await mkdir(path.join(output, 'driver-app', 'assets'), { recursive: true });
    await mkdir(path.join(output, 'about'));
    await mkdir(path.join(output, 'services'));
    await mkdir(path.join(output, 'compare'));
    await mkdir(path.join(output, 'faq'));
    await mkdir(path.join(output, 'blog'));
    const rootHtml = '<script type="module" src="/assets/passenger-build.js"></script><link rel="canonical" href="https://taxi-pro-il.netlify.app/"><link rel="icon" href="/branding/favicon.ico"><link rel="apple-touch-icon" href="/branding/apple-touch-icon-180.png"><meta property="og:image" content="/branding/taxipro-og-image.png"><script type="application/ld+json">/branding/taxipro-logo-flat.svg</script><div id="root">TAXIPRO — תכנון והזמנת נסיעה</div>';
    const staticPage = '<link rel="canonical" href="https://taxi-pro-il.netlify.app/about"><div id="root">Page</div>';
    await writeFile(path.join(output, 'index.html'), rootHtml);
    await writeFile(path.join(output, '_redirects'), '/* /index.html 200');
    await writeFile(path.join(output, '_headers'), `/order
  X-Robots-Tag: noindex, nofollow

/order/*
  X-Robots-Tag: noindex, nofollow

/order-taxi
  X-Robots-Tag: noindex, nofollow

/track-order
  X-Robots-Tag: noindex, nofollow

/track-order/*
  X-Robots-Tag: noindex, nofollow

/profile
  X-Robots-Tag: noindex, nofollow

/profile/*
  X-Robots-Tag: noindex, nofollow

/rate-ride
  X-Robots-Tag: noindex, nofollow

/ride/*
  X-Robots-Tag: noindex, nofollow

/smart-preview
  X-Robots-Tag: noindex, nofollow

/privacy-policy
  X-Robots-Tag: noindex, nofollow

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`);
    await writeFile(path.join(output, 'robots.txt'), 'Sitemap: https://taxi-pro-il.netlify.app/sitemap.xml');
    await writeFile(path.join(output, 'sitemap.xml'), '<urlset><url><loc>https://taxi-pro-il.netlify.app/</loc></url></urlset>');
    await writeFile(path.join(output, 'manifest.webmanifest'), JSON.stringify({
      icons: [{ src: '/branding/icon-192.png' }, { src: '/branding/icon-512.png' }]
    }));
    for (const file of [
      'favicon.ico', 'favicon-32.png', 'apple-touch-icon-180.png',
      'icon-192.png', 'icon-512.png', 'taxipro-icon.svg',
      'taxipro-logo-flat.svg', 'taxipro-og-image.png'
    ]) {
      await writeFile(path.join(output, 'branding', file), 'asset');
    }
    for (const route of ['about', 'services', 'compare', 'faq', 'blog']) {
      await writeFile(path.join(output, route, 'index.html'), staticPage);
    }
    await writeFile(path.join(output, 'assets', 'app.js'), 'app');
    await writeFile(path.join(output, 'driver-app', 'assets', 'driver-build.js'), 'driver');
    await writeFile(path.join(output, 'driver.html'), '<script src="/driver-app/assets/driver-build.js"></script>');

    assert.equal(verifyNetlifyOutput(output, 'passenger').target, 'passenger');
    await writeFile(path.join(output, 'index.html'), '<script type="module" src="/assets/admin-build.js"></script><div id="root"></div>');
    assert.equal(verifyNetlifyOutput(output, 'admin').target, 'admin');

    await rm(path.join(output, 'driver.html'));
    assert.throws(() => verifyNetlifyOutput(output, 'admin'), /Missing admin driver portal entrypoint/);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
