const NETLIFY_API = 'https://api.netlify.com/api/v1';
const RENDER_API = 'https://api.render.com/v1';

const NETLIFY_SITES = Object.freeze({
  passenger: {
    envId: 'NETLIFY_SITE_ID_PASSENGER',
    urlEnv: 'NETLIFY_URL_PASSENGER',
    defaultUrl: 'https://taxi-pro-il.netlify.app'
  },
  driver: {
    envId: 'NETLIFY_SITE_ID_DRIVER',
    urlEnv: 'NETLIFY_URL_DRIVER',
    defaultUrl: 'https://taxipro-il.netlify.app'
  },
  admin: {
    envId: 'NETLIFY_SITE_ID_ADMIN',
    urlEnv: 'NETLIFY_URL_ADMIN',
    defaultUrl: 'https://admenachem-il.netlify.app'
  }
});

async function requestJson(url, { headers = {}, method = 'GET', body, timeoutMs = 10_000 } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method,
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: controller.signal
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text.slice(0, 500) };
      }
    }
    if (!response.ok) {
      const providerMessage = typeof data?.message === 'string' ? data.message : `HTTP ${response.status}`;
      const error = new Error(providerMessage);
      error.status = response.status;
      throw error;
    }
    return { data, status: response.status };
  } finally {
    clearTimeout(timeout);
  }
}

function providerResult(name, configured, status, details = null) {
  return { name, configured, status, details };
}

export function createIntegrations({ env = process.env } = {}) {
  const siteEntries = Object.entries(NETLIFY_SITES).map(([key, config]) => ({
    key,
    url: env[config.urlEnv] || config.defaultUrl,
    siteId: env[config.envId] || ''
  }));
  const renderServiceId = env.RENDER_SERVICE_ID_BRIDGE || '';

  async function checkHttp(name, url) {
    if (!url) return providerResult(name, false, 'not_configured');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8_000), redirect: 'manual' });
      return providerResult(name, true, response.ok ? 'healthy' : 'error', { httpStatus: response.status });
    } catch {
      return providerResult(name, true, 'unreachable');
    }
  }

  async function checkNetlifySite({ key, url, siteId }) {
    if (!env.NETLIFY_AUTH_TOKEN || !siteId) {
      return providerResult(`netlify_${key}`, false, 'not_configured', { url });
    }
    try {
      const { data } = await requestJson(`${NETLIFY_API}/sites/${encodeURIComponent(siteId)}`, {
        headers: { authorization: `Bearer ${env.NETLIFY_AUTH_TOKEN}` }
      });
      return providerResult(`netlify_${key}`, true, 'healthy', {
        name: data?.name || key,
        url: data?.url || url,
        state: data?.published_deploy?.state || 'unknown'
      });
    } catch (error) {
      return providerResult(`netlify_${key}`, true, 'error', {
        statusCode: error.status || null,
        message: 'Netlify API check failed.'
      });
    }
  }

  async function checkRenderService() {
    if (!env.RENDER_API_KEY || !renderServiceId) {
      return providerResult('render_bridge', false, 'not_configured');
    }
    try {
      const { data } = await requestJson(`${RENDER_API}/services/${encodeURIComponent(renderServiceId)}`, {
        headers: { authorization: `Bearer ${env.RENDER_API_KEY}` }
      });
      return providerResult('render_bridge', true, 'healthy', {
        name: data?.name || 'WhatsApp Bridge',
        serviceType: data?.type || 'unknown',
        suspended: Boolean(data?.suspended)
      });
    } catch (error) {
      return providerResult('render_bridge', true, 'error', {
        statusCode: error.status || null,
        message: 'Render API check failed.'
      });
    }
  }

  async function diagnostics({ database }) {
    const checks = await Promise.all([
      checkHttp('passenger_site', siteEntries[0].url),
      checkHttp('driver_site', siteEntries[1].url),
      checkHttp('admin_site', siteEntries[2].url),
      checkHttp('bridge_health', env.RENDER_BRIDGE_URL ? `${env.RENDER_BRIDGE_URL.replace(/\/+$/, '')}/health` : ''),
      checkHttp('gas_health', env.GAS_HEALTH_URL || ''),
      checkRenderService(),
      ...siteEntries.map(checkNetlifySite),
      (async () => {
        if (!database) return providerResult('firebase_database', false, 'not_configured');
        try {
          await database.ref('masterControl/health').get();
          return providerResult('firebase_database', true, 'healthy');
        } catch {
          return providerResult('firebase_database', true, 'error', { message: 'Firebase database check failed.' });
        }
      })()
    ]);
    return checks;
  }

  async function triggerNetlifyDeploy(siteKey) {
    const site = siteEntries.find(entry => entry.key === siteKey);
    if (!site || !site.siteId || !env.NETLIFY_AUTH_TOKEN) {
      throw new Error(`Netlify deployment is not configured for ${siteKey}.`);
    }
    const { data } = await requestJson(`${NETLIFY_API}/sites/${encodeURIComponent(site.siteId)}/builds`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.NETLIFY_AUTH_TOKEN}` },
      body: {}
    });
    return {
      provider: 'netlify',
      site: siteKey,
      deployId: data?.id || null,
      state: data?.state || 'created'
    };
  }

  async function getNetlifyDeploys(siteKey) {
    const site = siteEntries.find(entry => entry.key === siteKey);
    if (!site || !site.siteId || !env.NETLIFY_AUTH_TOKEN) {
      throw new Error(`Netlify deployment is not configured for ${siteKey}.`);
    }
    const { data } = await requestJson(`${NETLIFY_API}/sites/${encodeURIComponent(site.siteId)}/deploys?per_page=10`, {
      headers: { authorization: `Bearer ${env.NETLIFY_AUTH_TOKEN}` }
    });
    return Array.isArray(data) ? data.map(item => ({
      id: item.id,
      state: item.state,
      createdAt: item.created_at,
      deployUrl: item.deploy_ssl_url || item.deploy_url || null,
      context: item.context || null
    })) : [];
  }

  async function triggerRenderDeploy() {
    if (!env.RENDER_API_KEY || !renderServiceId) {
      throw new Error('Render deployment is not configured for the WhatsApp Bridge.');
    }
    const { data } = await requestJson(`${RENDER_API}/services/${encodeURIComponent(renderServiceId)}/deploys`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RENDER_API_KEY}` },
      body: { clearCache: 'do_not_clear' }
    });
    return {
      provider: 'render',
      service: 'bridge',
      deployId: data?.id || null,
      status: data?.status || 'created'
    };
  }

  async function getRenderDeploys() {
    if (!env.RENDER_API_KEY || !renderServiceId) {
      throw new Error('Render deployment is not configured for the WhatsApp Bridge.');
    }
    const { data } = await requestJson(`${RENDER_API}/services/${encodeURIComponent(renderServiceId)}/deploys?limit=10`, {
      headers: { authorization: `Bearer ${env.RENDER_API_KEY}` }
    });
    const deploys = Array.isArray(data) ? data.map(item => item.deploy || item) : [];
    return deploys.map(item => ({
      id: item.id,
      status: item.status,
      createdAt: item.createdAt,
      finishedAt: item.finishedAt,
      commit: item.commit?.id || null
    }));
  }

  return {
    diagnostics,
    getNetlifyDeploys,
    getRenderDeploys,
    triggerNetlifyDeploy,
    triggerRenderDeploy
  };
}
