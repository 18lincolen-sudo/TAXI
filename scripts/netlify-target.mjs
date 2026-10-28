export const NETLIFY_SITES = Object.freeze({
  'taxi-pro-il': { target: 'passenger', url: 'https://taxi-pro-il.netlify.app' },
  'taxipro-il': { target: 'driver', url: 'https://taxipro-il.netlify.app' },
  'admenachem-il': { target: 'admin', url: 'https://admenachem-il.netlify.app' }
});

const validTargets = new Set(['admin', 'driver', 'passenger']);

export function resolveNetlifyTarget({ siteName = '', configuredTarget = '' } = {}) {
  const site = String(siteName).trim().toLowerCase();
  const configured = String(configuredTarget).trim().toLowerCase();
  const siteConfig = site ? NETLIFY_SITES[site] : undefined;

  if (site && !siteConfig) {
    throw new Error(`Unknown Netlify SITE_NAME="${site}". Add an explicit site mapping before building.`);
  }
  if (configured && !validTargets.has(configured)) {
    throw new Error(`Invalid NETLIFY_APP_TARGET="${configured}". Expected admin, driver, or passenger.`);
  }
  if (siteConfig && configured && configured !== siteConfig.target) {
    throw new Error(`NETLIFY_APP_TARGET="${configured}" conflicts with SITE_NAME="${site}" (${siteConfig.target}).`);
  }

  const target = configured || siteConfig?.target;
  if (!target) {
    throw new Error('Set SITE_NAME to one of the configured Netlify sites, or set NETLIFY_APP_TARGET for a local build.');
  }
  return target;
}

export function getNetlifySite(siteName) {
  const site = String(siteName || '').trim().toLowerCase();
  return NETLIFY_SITES[site] || null;
}
