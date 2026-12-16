function _getIntegrationsActionHandlers() {
  return {
  'testBridgeConnection': (p, s) => AuthService.testBridgeConnection(p, s),
  'proxyBridgeStatus': (p, s, t) => {
    try {
      // [FIX H-03] Defense-in-depth: Explicit admin check
      if (!Utils.checkAuth(t, 'admin', s)) {
          return Utils.error('Unauthorized: Admin access required', 401);
      }

      const url = p.bridgeUrl;
      const healthCheck = p.healthCheck === true;
      const key = healthCheck ? '' : Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      if (!url) return Utils.json({ ok: false, error: 'No Bridge URL provided' });

      // Google Apps Script does not provide the standard URL constructor.
      const domain = getBridgeProxyHostname(url);
      if (!domain) {
        return Utils.json({ ok: false, error: 'Invalid URL format' });
      }
      if (!isAllowedBridgeProxyHostname(domain)) {
        Utils.log("SECURITY", "Blocked unauthorized bridge status proxy attempt", { url, domain });
        return Utils.json({ ok: false, error: 'Domain not authorized for proxy' });
      }

      const endpoint = healthCheck ? 'health' : 'status';
      const resp = UrlFetchApp.fetch(`${url}/${endpoint}`, {
        method: 'get',
        headers: healthCheck ? {} : { 'x-api-key': key },
        muteHttpExceptions: true,
          timeout: 10000
      });

      if (resp.getResponseCode() === 200) {
        return Utils.json({ ok: true, data: JSON.parse(resp.getContentText()) });
      } else {
        return Utils.json({ ok: false, error: `Bridge error: ${resp.getResponseCode()}` });
      }
    } catch (e) {
      return Utils.json({ ok: false, error: e.toString() });
    }
  },
  'resetBridgeSession': (p, s, t) => {
    try {
      if (!Utils.checkAuth(t, 'admin', s)) return Utils.error('Unauthorized: Admin access required', 401);
      const url = String(p.bridgeUrl || '').replace(/\/$/, '');
      const role = String(p.role || '').trim().toLowerCase();
      const key = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      if (!url || !['dispatcher', 'driver', 'passenger'].includes(role)) return Utils.error('Bridge URL and valid role are required', 400);
      const domain = getBridgeProxyHostname(url);
      if (!domain) return Utils.error('Invalid URL format', 400);
      if (!isAllowedBridgeProxyHostname(domain)) return Utils.error('Domain not authorized for proxy', 403);
      const resp = UrlFetchApp.fetch(`${url}/reset-session`, {
        method: 'post', contentType: 'application/json', payload: JSON.stringify({ role }),
        headers: { 'x-api-key': key }, muteHttpExceptions: true, timeout: 10000
      });
      const body = JSON.parse(resp.getContentText() || '{}');
      const statusCode = resp.getResponseCode();
      if (statusCode < 200 || statusCode >= 300) {
        return Utils.error(body.error || `Bridge reset failed (HTTP ${statusCode})`, 502);
      }
      const resetError = getBridgeSessionResetError(body);
      if (resetError) return Utils.error(resetError, 502);
      return Utils.json({ ok: true, data: body, status_code: statusCode });
    } catch (e) { return Utils.error('Bridge session reset failed: ' + e.toString(), 502); }
  },
  /**
   * Allows the local bridge (cloudflared/ngrok) to update its public URL automatically.
   * Auth: requires authToken === BRIDGE_API_KEY (ScriptProperties preferred).
   */
  'updateBridgeUrl': (p, s, t) => {
    try {
      const bridgeKey = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
      if (!bridgeKey || String(t || '').trim() !== String(bridgeKey).trim()) return Utils.error('Unauthorized', 401, null);

      const url = String(p && (p.url || p.bridgeUrl || p.bridge_url) || '').trim().replace(/\/$/, '');
      if (!url || !/^https:\/\//.test(url)) return Utils.error('Invalid URL');

      const meta = {
        bridgeHostname: String(p && (p.hostname || p.host || p.bridgeHost || p.bridge_host) || '').trim(),
        tunnelType: String(p && (p.tunnelType || p.tunnel_type) || 'cloudflared').trim(),
        updatedAt: new Date().toISOString()
      };

      // Persist in Settings (and ScriptProperties via SettingsService.save)
      SettingsService.save({
        'WHATSAPP_BRIDGE_URL': url,
        'WHATSAPP_BRIDGE_URL_UPDATED_AT': meta.updatedAt,
        'WHATSAPP_BRIDGE_URL_UPDATED_BY': meta.bridgeHostname || 'unknown',
        'WHATSAPP_BRIDGE_TUNNEL_TYPE': meta.tunnelType
      });

      // Save() returns TextOutput; we still return ok json for callers
      try { SettingsService.getMap(true); } catch (e) { Utils.log('DEBUG', 'Settings cache refresh failed', e.toString()); }
      return Utils.json({ ok: true, data: { url, meta } });
    } catch (e) {
      Utils.log('ERROR', 'updateBridgeUrl failed', e.toString());
      return Utils.error('Failed to update bridge url');
    }
  },
  'openBridgeFolder': (p, s) => { // Alias for triggerFolderOpen
      return ActionHandlers.triggerFolderOpen(p, s);
  },
  'triggerFolderOpen': (p, s) => {
    try {
      const url = s['WHATSAPP_BRIDGE_URL'];
      // Fix: Consistent Key Retrieval
      const key = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];

      if (!url) return Utils.json({ ok: false, error: 'Bridge URL not configured' });

      const payload = {};
      if (p && p.path) payload.path = p.path;

      const resp = Utils.fetchWithRetry(`${url}/open-folder`, {
        method: 'POST',
        headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      return Utils.json({ ok: resp.getResponseCode() === 200 });
    } catch (e) { return Utils.json({ ok: false, error: 'Failed to trigger folder open' }); }
  },
  'pickBridgeFolder': (p, s) => {
    try {
      const url = s['WHATSAPP_BRIDGE_URL'];
      // Fix: Consistent Key Retrieval
      const key = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];

      if (!url) return Utils.json({ ok: false, error: 'Bridge URL not configured' });

      const resp = Utils.fetchWithRetry(`${url}/pick-folder`, {
        method: 'POST',
        headers: { 'x-api-key': key },
        muteHttpExceptions: true
      });

      if (resp.getResponseCode() === 200) {
          const json = JSON.parse(resp.getContentText());
          return Utils.json(json); // { success: true, path: "..." }
      }
      return Utils.json({ success: false, error: `Bridge Error (${resp.getResponseCode()})` });
    } catch (e) { return Utils.json({ success: false, error: 'Failed to communicate with bridge' }); }
  },
  'whatsappWebhook': (p, s, t) => {
    const bridgeKey = Utils.getSecret('BRIDGE_API_KEY') || s['BRIDGE_API_KEY'];
    if (!bridgeKey || String(t || '').trim() !== String(bridgeKey).trim()) {
      Utils.log("SECURITY", "Unauthorized whatsappWebhook access attempt", { hasAuthToken: !!t });
      return Utils.error('Unauthorized', 401);
    }
    if (p.payload?.lat && p.payload?.lng) {
      return BotService.handleWhatsAppLocation(p.payload, s);
    }
    if (p.payload?.message) {
      return BotService.handleWhatsAppMessage(p.payload, s);
    }
    return Utils.json({ ok: true, message: 'Empty payload ignored' });
  },
  'testWhatsApp': (p, s) => {
    const testMessage = p.message || '🧪 הודעת בדיקה מהמערכת';
    const target = p.target || s['TARGET_GROUP_JID'];

    if (!target) return Utils.error('No WhatsApp target configured');

    const result = WhatsAppService.sendMessage(target, testMessage, s, {
      context: { action: 'test', role: 'system' }
    });

    return Utils.json({ ok: result.ok, messageId: result.messageId, error: result.error });
  },
  // [FIX AI1] Gemini API Proxy - route AI calls through backend to protect API key
  'proxyGeminiAI': (p, s, t) => {
    try {
      const isAdmin = Utils.checkAuth(t, 'admin', s);
      if (!isAdmin) return Utils.error('Unauthorized: Admin access required', 401);

      const geminiKey = Utils.getSecret('GEMINI_API_KEY') || s['GEMINI_API_KEY'];
      if (!geminiKey) return Utils.error('GEMINI_API_KEY not configured in backend settings');

      const endpoint = p.endpoint || 'generateContent';
      const model = p.model || 'gemini-1.5-flash';
      const contents = p.contents || [];

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:${endpoint}?key=${geminiKey}`;

      const resp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ contents }),
        muteHttpExceptions: true
      });

      const responseCode = resp.getResponseCode();
      if (responseCode === 200) {
        const data = JSON.parse(resp.getContentText());
        return Utils.json({ ok: true, data });
      } else {
        return Utils.json({ ok: false, error: `Gemini API error: ${responseCode}`, details: resp.getContentText() });
      }
    } catch (e) {
      Utils.log('ERROR', 'proxyGeminiAI failed', e.toString());
      return Utils.error('Gemini proxy error: ' + e.toString());
    }
  },
  };
}
