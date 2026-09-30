const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const REPORT_PATH = path.join(ROOT, 'integration-audit-report.json');

function readEnv(filePath) {
  const env = {};
  const text = fs.readFileSync(filePath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2] || '';
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[match[1]] = value;
  }
  return env;
}

function ok(name, data = {}) {
  return { name, ok: true, ...data };
}

function fail(name, error, data = {}) {
  return { name, ok: false, error: String(error && error.message ? error.message : error), ...data };
}

async function fetchJson(url, options = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {
      // Keep text for diagnostics below.
    }
    return { status: res.status, ok: res.ok, text, json };
  } finally {
    clearTimeout(timer);
  }
}

async function postGas(webappUrl, action, payload = {}, authToken = '') {
  return fetchJson(webappUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, payload, authToken })
  });
}

async function waitForUrl(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch (_) {
      // Retry until timeout.
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return false;
}

function startVite(port) {
  const command = process.platform === 'win32' ? 'cmd.exe' : 'npm';
  const args = process.platform === 'win32'
    ? ['/c', 'npm.cmd', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort']
    : ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  const child = spawn(command, args, {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk.toString(); });
  child.stderr.on('data', chunk => { output += chunk.toString(); });
  return { child, getOutput: () => output };
}

function stopProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    return;
  }
  child.kill('SIGTERM');
}

async function auditPages() {
  const port = 5199;
  const server = startVite(port);
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const ready = await waitForUrl(baseUrl, 30000);
    if (!ready) return fail('frontend.pages', 'Vite dev server did not become ready', { output: server.getOutput().slice(-2000) });

    const { chromium } = require('playwright');
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const errors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', err => errors.push(err.message));

    const paths = ['/', '/admin.html', '/driver.html', '/passenger.html'];
    const pages = [];
    for (const pagePath of paths) {
      const response = await page.goto(`${baseUrl}${pagePath}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(1200);
      const text = (await page.locator('body').innerText({ timeout: 10000 })).replace(/\s+/g, ' ').trim();
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(800);
      const reloadText = (await page.locator('body').innerText({ timeout: 10000 })).replace(/\s+/g, ' ').trim();
      pages.push({
        path: pagePath,
        status: response ? response.status() : null,
        loaded: text.length > 0,
        reloadLoaded: reloadText.length > 0,
        sample: text.slice(0, 120)
      });
    }

    await browser.close();
    const criticalErrors = [...new Set(errors)].filter(text => !text.includes('unsupported MIME type'));
    return ok('frontend.pages', { pages, consoleErrors: criticalErrors });
  } catch (error) {
    return fail('frontend.pages', error);
  } finally {
    stopProcessTree(server.child);
  }
}

async function main() {
  const startedAt = new Date().toISOString();
  const results = [];

  let env = {};
  try {
    env = readEnv(ENV_PATH);
    const required = [
      'VITE_WEBAPP_URL',
      'VITE_WHATSAPP_RENDER_URL',
      'VITE_BRIDGE_API_KEY',
      'VITE_FIREBASE_DATABASE_URL',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_API_KEY'
    ];
    const missing = required.filter(key => !env[key]);
    results.push(missing.length ? fail('env.required', `Missing: ${missing.join(', ')}`) : ok('env.required', {
      renderHost: env.VITE_WHATSAPP_RENDER_URL ? new URL(env.VITE_WHATSAPP_RENDER_URL).host : '',
      gasHost: env.VITE_WEBAPP_URL ? new URL(env.VITE_WEBAPP_URL).host : '',
      firebaseProject: env.VITE_FIREBASE_PROJECT_ID
    }));
  } catch (error) {
    results.push(fail('env.required', error));
  }

  if (env.VITE_WHATSAPP_RENDER_URL) {
    const render = env.VITE_WHATSAPP_RENDER_URL.replace(/\/$/, '');
    try {
      const health = await fetchJson(`${render}/health`, {}, 45000);
      const sessions = health.json && health.json.sessions ? health.json.sessions : {};
      results.push(health.ok ? ok('render.health', { status: health.status, sessions }) : fail('render.health', `HTTP ${health.status}`));
    } catch (error) {
      results.push(fail('render.health', error));
    }

    try {
      const status = await fetchJson(`${render}/status`, { headers: { 'x-api-key': env.VITE_BRIDGE_API_KEY || '' } }, 45000);
      const data = status.json && status.json.data ? status.json.data : {};
      results.push(status.ok && status.json && status.json.ok ? ok('render.status', {
        status: status.status,
        connected: data.connected,
        roles: data.userData && data.userData.roles ? data.userData.roles : null
      }) : fail('render.status', `HTTP ${status.status}`));
    } catch (error) {
      results.push(fail('render.status', error));
    }
  }

  if (env.VITE_WEBAPP_URL) {
    try {
      const gas = await postGas(env.VITE_WEBAPP_URL, 'getSystemHealth');
      if (gas.ok && gas.json && gas.json.ok) {
        const data = gas.json.data || {};
        const renderUrl = data.renderUrl || data.render_url || data.WHATSAPP_RENDER_URL || data.WHATSAPPRENDERURL || '';
        const bridgeMode = String(data.bridgeMode || data.bridge_mode || data.BRIDGE_MODE || data.BRIDGEMODE || '').toUpperCase();
        const matchesEnv = renderUrl && env.VITE_WHATSAPP_RENDER_URL
          ? renderUrl.replace(/\/$/, '') === env.VITE_WHATSAPP_RENDER_URL.replace(/\/$/, '')
          : false;
        results.push(renderUrl && bridgeMode === 'AUTO' && matchesEnv ? ok('gas.systemHealth', {
          status: gas.status,
          data
        }) : fail('gas.systemHealth', 'GAS health does not expose the expected Render-first configuration', {
          status: gas.status,
          renderUrl,
          expectedRenderUrl: env.VITE_WHATSAPP_RENDER_URL,
          bridgeMode,
          data
        }));
      } else {
        results.push(fail('gas.systemHealth', `HTTP ${gas.status}`, { bodySample: gas.text.slice(0, 300) }));
      }
    } catch (error) {
      results.push(fail('gas.systemHealth', error));
    }

    try {
      const settings = await postGas(env.VITE_WEBAPP_URL, 'getSystemSettings');
      const data = settings.json && settings.json.data ? settings.json.data : {};
      const leakedKeys = Object.keys(data).filter(key => /(PASSWORD|TOKEN|SECRET|APIKEY|API_KEY|BRIDGEAPIKEY|BRIDGE_API_KEY)/i.test(key));
      if (settings.ok && settings.json && settings.json.ok) {
        results.push(leakedKeys.length === 0 ? ok('gas.publicSettings', {
          status: settings.status,
          keyCount: Object.keys(data).length,
          leakedKeys
        }) : fail('gas.publicSettings', 'Public settings response includes sensitive-looking keys', {
          status: settings.status,
          keyCount: Object.keys(data).length,
          leakedKeys
        }));
      } else {
        results.push(fail('gas.publicSettings', `HTTP ${settings.status}`, { bodySample: settings.text.slice(0, 300) }));
      }
    } catch (error) {
      results.push(fail('gas.publicSettings', error));
    }
  }

  if (env.VITE_FIREBASE_DATABASE_URL) {
    try {
      const firebase = await fetchJson(`${env.VITE_FIREBASE_DATABASE_URL.replace(/\/$/, '')}/.json?shallow=true`, {}, 30000);
      const permissionDenied = firebase.status === 401 || (firebase.json && firebase.json.error === 'Permission denied');
      results.push(permissionDenied ? ok('firebase.publicRules', {
        status: firebase.status,
        publicReadBlocked: true
      }) : fail('firebase.publicRules', `Expected public read to be blocked, got HTTP ${firebase.status}`));
    } catch (error) {
      results.push(fail('firebase.publicRules', error));
    }
  }

  results.push(await auditPages());

  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    ok: results.every(item => item.ok),
    results
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

main().catch(error => {
  const report = {
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    ok: false,
    results: [fail('audit', error)]
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.error(JSON.stringify(report, null, 2));
  process.exit(1);
});
