import { getNetlifySite, resolveNetlifyTarget } from './netlify-target.mjs';

const siteName = process.env.SITE_NAME || '';
const target = resolveNetlifyTarget({
  siteName,
  configuredTarget: process.env.NETLIFY_APP_TARGET || ''
});
const site = getNetlifySite(siteName);
const baseUrl = String(process.env.NETLIFY_SITE_URL || site?.url || '').replace(/\/+$/, '');

if (!baseUrl) {
  throw new Error('Set SITE_NAME to a configured Netlify site or provide NETLIFY_SITE_URL.');
}

const fetchOk = async (url, description) => {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`${description} returned HTTP ${response.status}: ${url}`);
  return response;
};

const home = await fetchOk(`${baseUrl}/`, 'Homepage');
const html = await home.text();
if (!/<div[^>]+id=["']root["']/.test(html)) throw new Error('Homepage response is missing the React root element.');
if (!new RegExp(`/assets/${target}-[^"']+\\.js`).test(html)) {
  throw new Error(`The published site does not contain the expected ${target} app entry bundle.`);
}

const assetPaths = [...html.matchAll(/(?:src|href)=["']([^"']+\/assets\/[^"']+)["']/g)]
  .map(match => match[1])
  .filter(path => path.startsWith('/') && !path.startsWith('//'));
if (!assetPaths.length) throw new Error('Homepage does not reference any published assets.');
for (const assetPath of new Set(assetPaths)) {
  await fetchOk(new URL(assetPath, `${baseUrl}/`).toString(), 'Homepage asset');
}

if (target === 'passenger') {
  const expectedCanonicalBase = site?.url || 'https://taxi-pro-il.netlify.app';
  const sitemapResponse = await fetchOk(`${baseUrl}/sitemap.xml`, 'Passenger sitemap');
  const sitemap = await sitemapResponse.text();
  if (!sitemap.includes(`<loc>${expectedCanonicalBase}/</loc>`)) {
    throw new Error(`Passenger sitemap is missing its canonical homepage URL: ${expectedCanonicalBase}`);
  }
  const sitemapRoutes = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)]
    .map(([, route]) => route || '/');
  if (!sitemapRoutes.length) throw new Error('Passenger sitemap contains no URLs.');

  const routeChecks = [
    ['/about', 'נסיעה מתחילה'],
    ['/services', 'השירותים שלנו'],
    ['/compare', 'כל פרטי הנסיעה.'],
    ['/faq', 'איך נוכל לעזור?'],
    ['/blog', 'מגזין המוניות']
  ];
  for (const [route, expectedContent] of routeChecks) {
    if (!sitemapRoutes.includes(route)) throw new Error(`Passenger sitemap is missing ${route}.`);
    const response = await fetchOk(`${baseUrl}${route}`, `Passenger route ${route}`);
    const pageHtml = await response.text();
    const canonical = pageHtml.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/)?.[1];
    if (canonical !== `${expectedCanonicalBase}${route}`) {
      throw new Error(`Passenger route ${route} has an unexpected canonical URL: ${canonical || 'missing'}`);
    }
    if (!pageHtml.includes(expectedContent)) {
      throw new Error(`Passenger route ${route} is not returning its pre-rendered page content.`);
    }
  }

  const privateRoute = await fetchOk(`${baseUrl}/order`, 'Passenger private route');
  if (!/noindex/i.test(privateRoute.headers.get('x-robots-tag') || '')) {
    throw new Error('Passenger order route is missing its noindex response header.');
  }
}

const probe = await fetchOk(`${baseUrl}/__taxipro_deploy_check__`, 'SPA fallback');
const probeHtml = await probe.text();
if (!/<div[^>]+id=["']root["']/.test(probeHtml)) throw new Error('SPA fallback did not return the application entrypoint.');

if (target === 'admin') {
  const driverResponse = await fetchOk(`${baseUrl}/driver.html`, 'Admin driver portal');
  const driverHtml = await driverResponse.text();
  const driverAssets = [...driverHtml.matchAll(/(?:src|href)=["']([^"']*driver-app\/assets\/[^"']+)["']/g)]
    .map(match => match[1]);
  if (!driverAssets.length) throw new Error('Admin driver portal does not reference driver-app assets.');
  for (const assetPath of new Set(driverAssets)) {
    await fetchOk(new URL(assetPath, `${baseUrl}/`).toString(), 'Admin driver portal asset');
  }
}

console.info(`Netlify deployment verified: ${target} at ${baseUrl}`);
