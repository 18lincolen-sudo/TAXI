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
    await mkdir(path.join(output, 'driver-app', 'assets'), { recursive: true });
    await writeFile(path.join(output, 'index.html'), '<script type="module" src="/assets/passenger-build.js"></script><div id="root"></div>');
    await writeFile(path.join(output, '_redirects'), '/* /index.html 200');
    await writeFile(path.join(output, '_headers'), `/assets/*
  Cache-Control: public, max-age=31536000, immutable
`);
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
