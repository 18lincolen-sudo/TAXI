const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { redactLibsignalSessionLogs } = require('./scripts/redact-libsignal-session-logs.cjs');

const unsafeLogs = [
  'console.warn("Session already closed", session);',
  'console.info("Closing session:", session);',
  'console.info("Opening session:", session);',
  'console.info("Removing old closed session:", oldestSession);',
];

test('redacts serialized Signal session objects from libsignal logs', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'taxipro-libsignal-redaction-'));
  const sessionRecordPath = path.join(directory, 'session_record.js');
  try {
    await fs.writeFile(sessionRecordPath, unsafeLogs.join('\n'), 'utf8');

    assert.equal(await redactLibsignalSessionLogs(sessionRecordPath), true);
    const patched = await fs.readFile(sessionRecordPath, 'utf8');
    for (const unsafeLog of unsafeLogs) assert.equal(patched.includes(unsafeLog), false);
    assert.match(patched, /Closing Signal session/);
    assert.match(patched, /Opening Signal session/);
    assert.match(patched, /Removing old closed Signal session/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('libsignal log redaction is safe to run repeatedly', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'taxipro-libsignal-redaction-'));
  const sessionRecordPath = path.join(directory, 'session_record.js');
  try {
    await fs.writeFile(sessionRecordPath, unsafeLogs.join('\n'), 'utf8');
    await redactLibsignalSessionLogs(sessionRecordPath);
    assert.equal(await redactLibsignalSessionLogs(sessionRecordPath), false);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('fails closed when libsignal changes the expected log statements', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'taxipro-libsignal-redaction-'));
  const sessionRecordPath = path.join(directory, 'session_record.js');
  try {
    await fs.writeFile(sessionRecordPath, 'class SessionRecord {}', 'utf8');
    await assert.rejects(redactLibsignalSessionLogs(sessionRecordPath), /Expected libsignal session log statement was not found/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
