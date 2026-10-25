import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const baseUrl = process.env.UI_AUDIT_BASE_URL || 'http://127.0.0.1:5187';
const scriptsUrl = process.env.UI_AUDIT_SCRIPTS_URL || '';
const email = process.env.UI_AUDIT_EMAIL || '';
const password = process.env.UI_AUDIT_PASSWORD || '';
const outputDir = path.join(root, 'artifacts', 'live-admin-audit');

if (!scriptsUrl || !email || !password) throw new Error('Missing UI audit credentials or SCRIPTS_URL environment variables');

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const login = await context.newPage();
const errors = [];
login.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
login.on('pageerror', error => errors.push(error.message));

await login.goto(`${baseUrl}/admin.html#/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
await login.waitForTimeout(1000);
const endpoint = login.locator('input[type="url"]');
if (await endpoint.count()) {
  await endpoint.fill(scriptsUrl);
}
await login.locator('input[type="email"]').fill(email);
await login.locator('input[type="password"]').fill(password);
await login.getByRole('button', { name: /כניסה למערכת/ }).click();
await login.waitForURL(/admin\.html#\/(dashboard|login)/, { timeout: 30000 });
await login.waitForTimeout(2500);

const loginState = {
  url: login.url(),
  bodyText: (await login.locator('body').innerText()).replace(/\s+/g, ' ').trim().slice(0, 500),
  hasDashboard: (await login.getByText('לוח בקרה', { exact: false }).count()) > 0,
};
if (!loginState.hasDashboard) {
  throw new Error(`Admin login did not reach dashboard: ${JSON.stringify(loginState)}`);
}

const routes = [
  { name: 'dashboard', hash: '#/dashboard' },
  { name: 'analytics', hash: '#/analytics' },
  { name: 'settings', hash: '#/settings' },
  { name: 'manual-driver', hash: '#/manual-add-driver' },
  { name: 'marketing', hash: '#/marketing' },
  { name: 'publish', hash: '#/publish' },
];
const viewports = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 1000 },
];

const results = [];
for (const viewport of viewports) {
  for (const route of routes) {
    const page = await context.newPage({ viewport: { width: viewport.width, height: viewport.height } });
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const pageErrors = [];
    page.on('console', message => { if (message.type() === 'error') pageErrors.push(message.text()); });
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(`${baseUrl}/admin.html${route.hash}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1800);
    const metrics = await page.evaluate(() => ({
      text: document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 220),
      bodyWidth: document.body.scrollWidth,
      viewportWidth: window.innerWidth,
      height: document.body.scrollHeight,
      viewportHeight: window.innerHeight,
      visibleButtons: [...document.querySelectorAll('button')].filter(el => el.getBoundingClientRect().width > 0).length,
      visibleInputs: [...document.querySelectorAll('input,select,textarea')].filter(el => el.getBoundingClientRect().width > 0).length,
    }));
    const screenshot = path.join(outputDir, `${viewport.name}-${route.name}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    results.push({ viewport: viewport.name, route: route.name, url: page.url(), metrics, horizontalOverflow: metrics.bodyWidth > metrics.viewportWidth + 1, pageErrors: [...new Set(pageErrors)], screenshot });
    await page.close();
  }
}

console.log(JSON.stringify({ loginState, results, loginErrors: [...new Set(errors)] }, null, 2));
await browser.close();
