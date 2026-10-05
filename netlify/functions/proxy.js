exports.handler = async (event) => {
  try {
    // SEC-006: API key authentication
    const apiKey = event.headers['x-api-key'] || '';
    const expectedKey = process.env.BRIDGE_API_KEY || process.env.PROXY_API_KEY;
    if (!expectedKey) {
      return {
        statusCode: 503,
        body: JSON.stringify({ ok: false, error: 'Server not configured (missing proxy authentication key)' })
      };
    }
    if (apiKey !== expectedKey) {
      return {
        statusCode: 401,
        body: JSON.stringify({ ok: false, error: 'Unauthorized: Invalid or missing API key' })
      };
    }

    const WEBAPP_URL = process.env.WEBAPP_URL || process.env.VITE_WEBAPP_URL;
    if (!WEBAPP_URL) {
      return {
        statusCode: 500,
        body: JSON.stringify({ ok: false, error: 'Server not configured (missing WEBAPP_URL)' })
      };
    }

    const body = event.body || '';
    const response = await fetch(WEBAPP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });

    const text = await response.text();
    return {
      statusCode: response.status,
      body: text
    };
  } catch (err) {
    console.error('Proxy error', err);
    return {
      statusCode: 500,
      body: JSON.stringify({ ok: false, error: 'Proxy Error' })
    };
  }
};
