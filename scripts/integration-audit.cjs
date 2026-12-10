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

async function postGasWithRetry(webappUrl, action, payload = {}, authToken = '', attempts = 3) {
  let last = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      last = await postGas(webappUrl, action, payload, authToken);
      if (last.ok || (last.status >= 400 && last.status < 500 && last.status !== 404)) return last;
    } catch (error) {
      last = { status: 0, ok: false, text: String(error), json: null };
    }
    if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 1500 * attempt));
  }
  return last;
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

    const entrypoints = [
      { role: 'passenger', path: '/', expectedText: 'נסיעה בראש שקט' },
      { role: 'admin', path: '/admin.html', expectedText: 'Premium Dispatch Platform' },
      { role: 'driver', path: '/driver.html', expectedText: 'פורטל נהגים' },
    ];
    const pages = [];
    for (const entrypoint of entrypoints) {
      const pagePath = entrypoint.path;
      const response = await page.goto(`${baseUrl}${pagePath}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(1200);
      const text = (await page.locator('body').innerText({ timeout: 10000 })).replace(/\s+/g, ' ').trim();
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(800);
      const reloadText = (await page.locator('body').innerText({ timeout: 10000 })).replace(/\s+/g, ' ').trim();
      pages.push({
        role: entrypoint.role,
        path: pagePath,
        status: response ? response.status() : null,
        loaded: text.includes(entrypoint.expectedText) && !text.includes('עמוד לא נמצא'),
        reloadLoaded: reloadText.includes(entrypoint.expectedText) && !reloadText.includes('עמוד לא נמצא'),
        sample: text.slice(0, 120)
      });
    }

    await browser.close();
    const criticalErrors = [...new Set(errors)].filter(text => !text.includes('unsupported MIME type'));
    const failedPages = pages.filter(item => item.status !== 200 || !item.loaded || !item.reloadLoaded);
    return failedPages.length || criticalErrors.length
      ? fail('frontend.pages', 'One or more app entrypoints failed to load or reload', { pages, consoleErrors: criticalErrors })
      : ok('frontend.pages', { pages, consoleErrors: criticalErrors });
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
  let webappUrl = '';
  let renderUrl = '';
  try {
    env = readEnv(ENV_PATH);
    webappUrl = env.VITE_WEBAPP_URL || env.GAS_SCRIPT_URL || '';
    renderUrl = env.VITE_WHATSAPP_RENDER_URL || env.RENDER_URL || '';
    const required = [
      'VITE_FIREBASE_DATABASE_URL',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_API_KEY'
    ];
    const missing = required.filter(key => !env[key]);
    if (!webappUrl) missing.push('VITE_WEBAPP_URL (or GAS_SCRIPT_URL)');
    if (!renderUrl) missing.push('VITE_WHATSAPP_RENDER_URL (or RENDER_URL)');
    const conflicts = [];
    if (env.VITE_WEBAPP_URL && env.GAS_SCRIPT_URL && env.VITE_WEBAPP_URL.replace(/\/$/, '') !== env.GAS_SCRIPT_URL.replace(/\/$/, '')) {
      conflicts.push('VITE_WEBAPP_URL != GAS_SCRIPT_URL');
    }
    if (env.VITE_WHATSAPP_RENDER_URL && env.RENDER_URL && env.VITE_WHATSAPP_RENDER_URL.replace(/\/$/, '') !== env.RENDER_URL.replace(/\/$/, '')) {
      conflicts.push('VITE_WHATSAPP_RENDER_URL != RENDER_URL');
    }
    results.push(missing.length || conflicts.length ? fail('env.required', [
      missing.length ? `Missing: ${missing.join(', ')}` : '',
      conflicts.length ? `Conflicts: ${conflicts.join(', ')}` : ''
    ].filter(Boolean).join('; ')) : ok('env.required', {
      renderHost: new URL(renderUrl).host,
      gasHost: new URL(webappUrl).host,
      firebaseProject: env.VITE_FIREBASE_PROJECT_ID
    }));
  } catch (error) {
    results.push(fail('env.required', error));
  }

  if (renderUrl) {
    const render = renderUrl.replace(/\/$/, '');
    try {
      const health = await fetchJson(`${render}/health`, {}, 45000);
      const sessions = health.json && health.json.sessions ? health.json.sessions : {};
      results.push(health.ok ? ok('render.health', { status: health.status, sessions }) : fail('render.health', `HTTP ${health.status}`));
    } catch (error) {
      results.push(fail('render.health', error));
    }

    if (env.BRIDGE_API_KEY) {
      try {
        const status = await fetchJson(`${render}/status`, { headers: { 'x-api-key': env.BRIDGE_API_KEY } }, 45000);
        const data = status.json && status.json.data ? status.json.data : {};
        results.push(status.ok && status.json && status.json.ok ? ok('render.status', {
          status: status.status,
          connected: data.connected,
          roles: data.userData && data.userData.roles ? data.userData.roles : null
        }) : fail('render.status', `HTTP ${status.status}`));
      } catch (error) {
        results.push(fail('render.status', error));
      }
    } else {
      results.push(ok('render.status', { skipped: 'BRIDGE_API_KEY is server-side only and is not configured in the frontend env' }));
    }
  }

  if (webappUrl) {
    try {
      // This audit has no administrator login session. Use the public settings
      // action rather than calling the admin-only getSystemHealth endpoint.
      const gas = await postGasWithRetry(webappUrl, 'getSystemSettings');
      if (gas.ok && gas.json && gas.json.ok) {
        const data = gas.json.data || {};
        const configuredRenderUrl = data.WHATSAPP_RENDER_URL || data.WHATSAPPRENDERURL || '';
        const bridgeMode = String(data.BRIDGE_MODE || data.BRIDGEMODE || '').toUpperCase();
        const matchesEnv = configuredRenderUrl && renderUrl
          ? configuredRenderUrl.replace(/\/$/, '') === renderUrl.replace(/\/$/, '')
          : false;
        // Both AUTO (Render-first with fallback) and RENDER (Render-only) are
        // supported production modes. A matching Render URL is required either way.
        results.push(configuredRenderUrl && ['AUTO', 'RENDER'].includes(bridgeMode) && matchesEnv ? ok('gas.bridgeConfig', {
          status: gas.status,
          bridgeMode,
          renderHost: new URL(configuredRenderUrl).host
        }) : fail('gas.bridgeConfig', 'GAS public settings do not match the expected Render-first configuration', {
          status: gas.status,
          renderHost: configuredRenderUrl ? new URL(configuredRenderUrl).host : '',
          expectedRenderHost: renderUrl ? new URL(renderUrl).host : '',
          bridgeMode,
        }));
      } else {
        results.push(fail('gas.bridgeConfig', `HTTP ${gas.status}`, { bodySample: gas.text.slice(0, 300) }));
      }
    } catch (error) {
      results.push(fail('gas.bridgeConfig', error));
    }

    try {
      const settings = await postGasWithRetry(webappUrl, 'getSystemSettings');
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
