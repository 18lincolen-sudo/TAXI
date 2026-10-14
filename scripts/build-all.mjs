import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(root, 'dist');
const runNpm = (args) => process.platform === 'win32'
  ? spawnSync('cmd.exe', ['/d', '/s', '/c', `npm.cmd ${args.join(' ')}`], { cwd: root, stdio: 'inherit', env: { ...process.env } })
  : spawnSync('npm', args, { cwd: root, stdio: 'inherit', env: { ...process.env } });

// dist is a generated release directory. Remove only this exact directory so
// no stale root files can be mistaken for a deployable application.
rmSync(dist, { recursive: true, force: true });

for (const target of ['passenger', 'driver', 'admin']) {
  const result = runNpm(['run', `build:${target}`]);
  if (result.status !== 0) process.exit(result.status || 1);
}

const verify = runNpm(['run', 'verify:release']);
process.exit(verify.status ?? 1);
