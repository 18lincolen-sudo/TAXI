const fs = require('node:fs/promises');
const path = require('node:path');

const logRedactions = [
  ['console.warn("Session already closed", session);', 'console.warn("Session already closed.");'],
  ['console.info("Closing session:", session);', 'console.info("Closing Signal session.");'],
  ['console.info("Opening session:", session);', 'console.info("Opening Signal session.");'],
  ['console.info("Removing old closed session:", oldestSession);', 'console.info("Removing old closed Signal session.");'],
];

async function redactLibsignalSessionLogs(sessionRecordPath) {
  let source = await fs.readFile(sessionRecordPath, 'utf8');
  let changed = false;

  for (const [unsafeLog, safeLog] of logRedactions) {
    const unsafeCount = source.split(unsafeLog).length - 1;
    const safeCount = source.split(safeLog).length - 1;
    if (unsafeCount > 1 || (unsafeCount && safeCount)) {
      throw new Error('Unexpected duplicate or mixed libsignal session log statements.');
    }
    if (unsafeCount === 1) {
      source = source.replace(unsafeLog, safeLog);
      changed = true;
    } else if (safeCount !== 1) {
      throw new Error('Expected libsignal session log statement was not found. Review the dependency version.');
    }
  }

  if (changed) await fs.writeFile(sessionRecordPath, source, 'utf8');
  return changed;
}

if (require.main === module) {
  const sessionRecordPath = path.resolve(__dirname, '../node_modules/libsignal/src/session_record.js');
  redactLibsignalSessionLogs(sessionRecordPath)
    .then(changed => console.info(changed
      ? 'Redacted sensitive libsignal session logs.'
      : 'libsignal session logs are already redacted.'))
    .catch(error => {
      console.error(`Could not safely redact libsignal session logs: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { redactLibsignalSessionLogs };
