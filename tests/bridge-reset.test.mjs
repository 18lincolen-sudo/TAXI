import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { clearSessionAuthState } = require('../bridge/session-storage.js');
const { parseCorsOrigins } = require('../bridge/cors-config.js');
const gasSource = await readFile(new URL('../GS/integrations/BridgeActionHelpers.gs', import.meta.url), 'utf8');
const bridgeSource = await readFile(new URL('../bridge/multi-bot.js', import.meta.url), 'utf8');

test('bridge CORS configuration handles wildcard and explicit origins', () => {
  assert.deepEqual(parseCorsOrigins(undefined), [
    'https://taxi-pro-il.netlify.app',
    'https://taxipro-il.netlify.app',
    'https://admenachem-il.netlify.app'
  ]);
  assert.equal(parseCorsOrigins(' * '), '*');
  assert.deepEqual(parseCorsOrigins('https://taxi.example, https://admin.example'), [
    'https://taxi-pro-il.netlify.app',
    'https://taxipro-il.netlify.app',
    'https://admenachem-il.netlify.app',
    'https://taxi.example',
    'https://admin.example'
  ]);
  assert.deepEqual(parseCorsOrigins(' , '), [
    'https://taxi-pro-il.netlify.app',
    'https://taxipro-il.netlify.app',
    'https://admenachem-il.netlify.app'
  ]);
});

function extractFunction(source, functionName) {
  const start = source.indexOf(`function ${functionName}(`);
  assert.notEqual(start, -1, `${functionName} should exist`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index++) {
    if (source[index] === '{') depth++;
    if (source[index] === '}' && --depth === 0) return source.slice(start, index + 1);
  }
  assert.fail(`Could not find the end of ${functionName}`);
}

test('Apps Script bridge URL validation works without the URL global', () => {
  const sandbox = {};
  vm.runInNewContext(
    `${extractFunction(gasSource, 'getBridgeProxyHostname')}; ${extractFunction(gasSource, 'isAllowedBridgeProxyHostname')};`,
    sandbox
  );
  const getHostname = vm.runInNewContext('getBridgeProxyHostname', sandbox);
  const isAllowed = vm.runInNewContext('isAllowedBridgeProxyHostname', sandbox);

  assert.equal(getHostname('https://taxi-bridge.onrender.com/'), 'taxi-bridge.onrender.com');
  assert.equal(getHostname('http://localhost:3000'), 'localhost');
  assert.equal(isAllowed(getHostname('https://taxi-bridge.onrender.com')), true);
  assert.equal(isAllowed(getHostname('https://attacker.example')), false);
  assert.equal(getHostname('https://user@taxi-bridge.onrender.com'), '');
  assert.equal(getHostname('https://taxi-bridge.onrender.com:70000'), '');
  assert.doesNotMatch(gasSource, /new URL\s*\(/);
});

test('Apps Script only confirms resets acknowledged by the current bridge version', () => {
  const sandbox = {};
  vm.runInNewContext(`${extractFunction(gasSource, 'getBridgeSessionResetError')};`, sandbox);
  const getResetError = vm.runInNewContext('getBridgeSessionResetError', sandbox);

  assert.equal(getResetError({ success: true, storage: 'mongodb' }), '');
  assert.equal(getResetError({ success: true, storage: 'filesystem' }), '');
  assert.match(getResetError({ success: true }), /outdated/);
  assert.equal(getResetError({ success: false, error: 'Mongo unavailable' }), 'Mongo unavailable');
});

test('bridge reset clears filesystem auth and initializes a QR-ready session', async () => {
  const sessionDir = await mkdtemp(path.join(os.tmpdir(), 'taxi-bridge-reset-'));
  try {
    const authDir = path.join(sessionDir, 'auth_driver');
    await mkdir(authDir);
    await writeFile(path.join(authDir, 'creds.json'), '{}');

    const result = await clearSessionAuthState('driver', sessionDir, null);

    assert.deepEqual(result, { storage: 'filesystem' });
    await assert.rejects(readFile(path.join(authDir, 'creds.json')));
    assert.match(bridgeSource, /if \(sessions\[role\] !== sock\) return;/);
    assert.match(bridgeSource, /oldSocket\.end\(new Error\('Session reset requested'\)\)/);
    assert.match(bridgeSource, /initializeSession\(role\)\s*\.catch/);
  } finally {
    await rm(sessionDir, { recursive: true, force: true });
  }
});

test('bridge reset clears persisted MongoDB auth documents', async () => {
  let deletedCollection = '';
  let deletedFilter;
  const mongoDb = {
    collection(name) {
      deletedCollection = name;
      return {
        async deleteMany(filter) {
          deletedFilter = filter;
          return { deletedCount: 3 };
        }
      };
    }
  };

  const result = await clearSessionAuthState('passenger', '', mongoDb);

  assert.deepEqual(result, { storage: 'mongodb', deletedCount: 3 });
  assert.equal(deletedCollection, 'auth_passenger');
  assert.deepEqual(deletedFilter, {});
});
