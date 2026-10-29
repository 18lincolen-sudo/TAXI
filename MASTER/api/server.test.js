import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthMiddleware, parseAdminUids } from './auth.js';
import { createMasterApp } from './server.js';
import { CONTENT_KEY_PATTERN, isPublicContentKey, isValidSiteKey, validateConfirmation, validateContentValue, validateRevision } from './validation.js';

test('admin allowlist contains only non-empty UID entries', () => {
  assert.deepEqual([...parseAdminUids('admin-uid, , second-uid ')], ['admin-uid', 'second-uid']);
  assert.equal(parseAdminUids('').size, 0);
});

test('MASTER content validates site, keys, values and optimistic revisions', () => {
  assert.equal(isValidSiteKey('passenger'), true);
  assert.equal(isValidSiteKey('bridge'), false);
  assert.equal(isPublicContentKey('passenger', 'home.hero.title.first.he'), true);
  assert.equal(isPublicContentKey('passenger', 'homepage.title'), false);
  assert.equal(CONTENT_KEY_PATTERN.test('homepage.hero.title'), true);
  assert.equal(CONTENT_KEY_PATTERN.test('../secrets'), false);
  assert.equal(validateContentValue('title'), true);
  assert.equal(validateContentValue('\u0000'), false);
  assert.equal(validateContentValue('x'.repeat(20_001)), false);
  assert.equal(validateRevision(0), true);
  assert.equal(validateRevision(-1), false);
  assert.equal(validateRevision(1.5), false);
  assert.equal(validateConfirmation('DEPLOY PASSENGER', 'DEPLOY PASSENGER'), true);
  assert.equal(validateConfirmation('deploy passenger', 'DEPLOY PASSENGER'), false);
});

test('Firebase identity middleware requires an allowlisted verified UID', async () => {
  const allowedUids = new Set(['admin-uid']);
  let nextCalled = false;
  const middleware = createAuthMiddleware({
    allowedUids,
    verifyIdToken: async token => {
      if (token === 'invalid') throw new Error('bad token');
      return { uid: token, email: 'admin@example.test' };
    }
  });
  const response = () => ({
    statusCode: 200,
    payload: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; }
  });

  const missingResponse = response();
  await middleware({ get: () => '' }, missingResponse, () => { nextCalled = true; });
  assert.equal(missingResponse.statusCode, 401);
  assert.equal(nextCalled, false);

  const forbiddenResponse = response();
  await middleware({ get: () => 'Bearer other-uid' }, forbiddenResponse, () => { nextCalled = true; });
  assert.equal(forbiddenResponse.statusCode, 403);
  assert.equal(nextCalled, false);

  const allowedResponse = response();
  const req = { get: () => 'Bearer admin-uid' };
  await middleware(req, allowedResponse, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(req.masterAdmin.uid, 'admin-uid');
});

test('MASTER API protects admin routes and exposes only text in public content', async t => {
  const database = {
    ref(path) {
      return {
        get: async () => ({
          val: () => path === 'masterControl/content/passenger'
            ? {
                'home.hero.eyebrow.he': { value: 'TAXIPRO' },
                'homepage.title': { value: 'TAXIPRO' },
                'invalid.value': { value: 42 },
                _audit: { event: { value: 'private' } }
            }
            : null
        })
      };
    }
  };
  const app = createMasterApp({
    env: { MASTER_ADMIN_UIDS: 'admin-uid', MASTER_ALLOWED_ORIGINS: 'https://taxi-pro-il.netlify.app' },
    auth: { verifyIdToken: async token => ({ uid: token, email: 'admin@example.test' }) },
    database,
    integrations: { diagnostics: async () => [] }
  });
  const server = app.listen(0);
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  await new Promise(resolve => server.once('listening', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);

  const unauthorized = await fetch(`${baseUrl}/api/v1/me`);
  assert.equal(unauthorized.status, 401);

  const identity = await fetch(`${baseUrl}/api/v1/me`, {
    headers: { authorization: 'Bearer admin-uid' }
  });
  assert.equal(identity.status, 200);
  assert.deepEqual(await identity.json(), { uid: 'admin-uid', email: 'admin@example.test' });

  const publicContent = await fetch(`${baseUrl}/api/v1/public/content/passenger`);
  assert.equal(publicContent.status, 200);
  assert.deepEqual((await publicContent.json()).content, { 'home.hero.eyebrow.he': 'TAXIPRO' });

  const unsupportedWrite = await fetch(`${baseUrl}/api/v1/content/passenger/private.key`, {
    method: 'PUT',
    headers: {
      authorization: 'Bearer admin-uid',
      'content-type': 'application/json',
      origin: 'https://taxi-pro-il.netlify.app'
    },
    body: JSON.stringify({ value: 'private', revision: 0 })
  });
  assert.equal(unsupportedWrite.status, 400);
  assert.equal(unsupportedWrite.headers.get('access-control-allow-origin'), 'https://taxi-pro-il.netlify.app');
});
