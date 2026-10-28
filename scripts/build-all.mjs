import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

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

const driverOutput = resolve(dist, 'admin', 'driver-app');
const previousPwaSetting = process.env.TAXI_DISABLE_PWA;
process.env.TAXI_DISABLE_PWA = 'true';
try {
  await build({
    mode: 'driver',
    base: '/driver-app/',
    build: { outDir: driverOutput, emptyOutDir: true }
  });
} finally {
  if (previousPwaSetting === undefined) delete process.env.TAXI_DISABLE_PWA;
  else process.env.TAXI_DISABLE_PWA = previousPwaSetting;
}
mkdirSync(resolve(dist, 'admin'), { recursive: true });
copyFileSync(resolve(driverOutput, 'index.html'), resolve(dist, 'admin', 'driver.html'));

const verify = runNpm(['run', 'verify:release']);
process.exit(verify.status ?? 1);
