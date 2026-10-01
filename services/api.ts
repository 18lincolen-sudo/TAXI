import { ApiResponse, Order, Driver, LoginPayload, DashboardStats, SystemSettings } from '../types';
import { normalizeResponseKeys, toSnakeCaseLite } from '../utils/apiUtils';

/* ============================================================================
   TELEGRAM ALERT THROTTLE
   Prevents spamming when repeated errors occur (e.g. bridge offline)
   ============================================================================ */
const TG_COOLDOWN_KEY = 'telegram_alert_cooldowns';
const TELEGRAM_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes per alert type

function loadCooldowns(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(TG_COOLDOWN_KEY) || '{}');
  } catch { return {}; }
}

function saveCooldowns(map: Record<string, number>) {
  try { localStorage.setItem(TG_COOLDOWN_KEY, JSON.stringify(map)); } catch {}
}

/* ============================================================================
   BRIDGE URL CONSTANTS – MUST MATCH .env VARIABLE NAMES
   ============================================================================
   These constants read from Vite environment variables (injected at build
   time from .env or .env.example). The naming convention is:

       VITE_<PURPOSE>_<TRANSPORT>_<ROLE>
                       │           │
                       │           └─ RENDER | BRIDGE  (the latter is the local bridge)
                       └─ WHATSAPP

   So:
       VITE_WHATSAPP_RENDER_URL  →  cloud bridge (Render)
       VITE_WHATSAPP_BRIDGE_URL  →  local bridge (machine running the office PC)
       VITE_BRIDGE_API_KEY       →  shared secret between GAS, frontend & Render

   If you rename a var in .env you MUST also rename it here, otherwise the
   fallback (hardcoded) value will be used silently.
   ========================================================================== */

/**
 * Cloud (Render) WhatsApp bridge URL.
 * Source env var: VITE_WHATSAPP_RENDER_URL
 * Fallback:       https://taxi-jer8.onrender.com
 * Used by:        ServerStatusWidget, Settings page (Wake Up button)
 */
export const DEFAULT_RENDER_URL =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_WHATSAPP_RENDER_URL) ||
  'https://taxi-jer8.onrender.com';

/**
 * Local WhatsApp bridge URL (ngrok or LAN).
 * Source env var: VITE_WHATSAPP_BRIDGE_URL
 * Fallback:       '' (no local bridge configured by default)
 * Used by:        Settings page (Local Bridge card)
 */
export const DEFAULT_LOCAL_BRIDGE_URL =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_WHATSAPP_BRIDGE_URL) ||
  '';

/**
 * Shared secret for the bridge (must match Render + GAS).
 * Source env var: VITE_BRIDGE_API_KEY
 * Fallback:       '' (empty – calls will be rejected by Render)
 * IMPORTANT:      rotate the key in Render dashboard + GAS settings if leaked.
 */
export const DEFAULT_BRIDGE_API_KEY =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_BRIDGE_API_KEY) ||
  '';

/**
 * Returns the current Render URL (from env or fallback).
 * Use this in components that ping the bridge (e.g. ServerStatusWidget).
 */
export const getRenderUrl = (): string => {
  return DEFAULT_RENDER_URL || '';
};

/**
 * Returns the current local bridge URL (from env or fallback).
 * Use this in components that ping the local bridge.
 */
export const getLocalBridgeUrl = (): string => {
  return DEFAULT_LOCAL_BRIDGE_URL || '';
};

export const maskSensitive = (val: string | undefined): string => {
  if (!val || typeof val !== 'string') return '(empty)';
  if (val.length <= 8) return '***';
  return val.slice(0, 4) + '****' + val.slice(-4);
};

export const logBridgeEnvDiagnostics = (): void => {
  const v = (key: string) => (import.meta as any).env?.[key];
  // SAFEGUARD: never log raw API key values
  console.info('[Bridge Env]', {
    'VITE_WHATSAPP_RENDER_URL': v('VITE_WHATSAPP_RENDER_URL') ? 'set' : 'missing',
    'VITE_WHATSAPP_BRIDGE_URL': v('VITE_WHATSAPP_BRIDGE_URL') ? 'set' : 'missing',
    'VITE_BRIDGE_API_KEY': v('VITE_BRIDGE_API_KEY') ? `set (${maskSensitive(v('VITE_BRIDGE_API_KEY'))})` : 'missing',
    effective: {
      render: DEFAULT_RENDER_URL,
      local: DEFAULT_LOCAL_BRIDGE_URL || '(none)',
      apiKeyPresent: !!DEFAULT_BRIDGE_API_KEY
    }
  });
};

export const DEFAULT_WEBAPP_URL = (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_WEBAPP_URL) || 'https://script.google.com/macros/s/AKfycbwwcnYqTCPHjMu10mMNe2CaxZROcNytYRb_xULmLFCQ_qqT5MbHYVS5ndLi0C3Wx40ggQ/exec';

let cachedScriptsUrl: string | null = null;

const getApiUrl = (): string => {
  // 1. Check cached URL
  if (cachedScriptsUrl && cachedScriptsUrl.startsWith('https://')) return cachedScriptsUrl;

  // 2. Main localStorage key (Unified)
  const savedUrl = localStorage.getItem('taxi_app_script_url');
  if (savedUrl && savedUrl.startsWith('https://')) {
    cachedScriptsUrl = savedUrl;
    return savedUrl;
  }

  // 3. Migration: Check legacy localStorage v3/v2 and move to unified key
  const legacyV3 = localStorage.getItem('taxi_app_script_url_v3');
  if (legacyV3 && legacyV3.startsWith('https://')) {
    localStorage.setItem('taxi_app_script_url', legacyV3);
    localStorage.removeItem('taxi_app_script_url_v3');
    cachedScriptsUrl = legacyV3;
    return legacyV3;
  }

  // 4. Use build-time VITE_WEBAPP_URL
  if (DEFAULT_WEBAPP_URL && DEFAULT_WEBAPP_URL.startsWith('https://')) {
    cachedScriptsUrl = DEFAULT_WEBAPP_URL;
    return DEFAULT_WEBAPP_URL;
  }

  return '';
};

export const initializeApiUrl = async (settingsUrl?: string): Promise<string> => {
  if (settingsUrl && settingsUrl.startsWith('https://')) {
    cachedScriptsUrl = settingsUrl;
    localStorage.setItem('taxi_app_script_url', settingsUrl);
    return settingsUrl;
  }

  const fromStore = localStorage.getItem('taxi_app_script_url');
  if (fromStore && fromStore.startsWith('https://')) {
    cachedScriptsUrl = fromStore;
    return fromStore;
  }

  return getApiUrl();
};

/**
 * Sends a notification to the Telegram management bot
 * Used for critical system errors and infrastructure reports
 */
// Use in-memory Map instead of localStorage for Telegram throttle
const telegramCooldownStore = new Map<string, number>();

export const sendToTelegram = async (message: string, isError: boolean = true) => {
  const key = `${isError ? 'err' : 'info'}:${message.slice(0, 60)}`;
  const now = Date.now();
  const lastSent = telegramCooldownStore.get(key);
  if (lastSent && now - lastSent < TELEGRAM_COOLDOWN_MS) {
    return; // skip duplicate alert within cooldown window
  }
  telegramCooldownStore.set(key, now);

  try {
    const prefix = isError ? '🚨 *שגיאת מערכת:* ' : 'ℹ️ *עדכון מערכת:* ';
    const fullMessage = `${prefix}\n${message}`;
    await sendToBackend('sendSystemTelegramAlert', { message: fullMessage });
  } catch (e) {
    console.warn('Failed to send telegram alert', e);
  }
};



export const compareIds = (id1: any, id2: any): boolean => {
  if (!id1 || !id2) return false;
  const clean = (id: any) => String(id).trim().replace(/^TAXI-/, '').toLowerCase();
  return clean(id1) === clean(id2);
};

export interface SendOptions {
  raw?: boolean;
  token?: string;
  isRetry?: boolean;
}

/**
 * Core communication utility with GAS backend
 * [FIX IMP-001] Auto-refreshes admin token on 401 Unauthorized responses
 */
let _isRefreshingToken = false;
let _refreshPromise: Promise<string | null> | null = null;

export const sendToBackend = async <T>(
  action: string,
  payload: any = {},
  options: SendOptions | boolean = false
): Promise<ApiResponse<T>> => {
  try {
    const isRaw = typeof options === 'boolean' ? options : !!options.raw;
    const providedToken = typeof options === 'object' ? options.token : null;

    let token = providedToken || localStorage.getItem('taxi_auth_token') || '';

    if (!providedToken && !token.startsWith('adm_')) {
      try {
        const { getAuth } = await import('firebase/auth');
        const auth = getAuth();
        if (auth.currentUser) {
          token = await auth.currentUser.getIdToken();
        }
      } catch (e) {
        token = token || localStorage.getItem('taxi_driver_token') || localStorage.getItem('taxi_passenger_token') || '';
      }
    }

    const url = getApiUrl();
    if (!url) return { ok: false, error: 'כתובת השרת לא הוגדרה.' };

    const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
      Promise.race([
        promise,
        new Promise<T>((_, reject) =>
          setTimeout(() => reject(new Error('TIMEOUT')), ms)
        ) as Promise<T>,
      ]);

    const response = await withTimeout(
      fetch(url, {
        method: 'POST',
        mode: 'cors',
        cache: 'no-cache',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action,
          payload: toSnakeCaseLite(payload),
          authToken: token,
        }),
      }),
      45000
    );

    if (!response.ok) {
      const err = `שגיאת שרת (${response.status})`;
      if (response.status >= 500) sendToTelegram(`כשל שרת (HTTP ${response.status}) בפעולה: ${action}`);
      return { ok: false, error: err, error_code: `HTTP_${response.status}` };
    }

    const text = await response.text();
    try {
      const data = JSON.parse(text);
      const result = isRaw ? data : normalizeResponseKeys(data);

      const isRetry = typeof options === 'object' && !!options.isRetry;
      if (!result.ok && result.error && String(result.error).toLowerCase().includes('unauthorized') && !isRetry) {
        if (_refreshPromise) {
          const newToken = await _refreshPromise;
          if (newToken) {
            const nextOpts: SendOptions = typeof options === 'object' ? { ...options, token: newToken, isRetry: true } : { token: newToken, isRetry: true, raw: options };
            return sendToBackend<T>(action, payload, nextOpts);
          }
        } else {
          const adminToken = localStorage.getItem('taxi_auth_token');
          if (adminToken) {
            _refreshPromise = (async () => {
              try {
                const refreshRes = await sendToBackend<{ token: string }>('refreshAdminToken', {}, { token: adminToken, isRetry: true });
                if (refreshRes.ok && refreshRes.data?.token) {
                  localStorage.setItem('taxi_auth_token', refreshRes.data.token);
                  return refreshRes.data.token;
                }
              } catch (e) {
                console.error('Token refresh failed:', e);
              }
              return null;
            })();

            try {
              const newToken = await _refreshPromise;
              if (newToken) {
                const nextOpts: SendOptions = typeof options === 'object' ? { ...options, token: newToken, isRetry: true } : { token: newToken, isRetry: true, raw: options };
                return sendToBackend<T>(action, payload, nextOpts);
              }
            } finally {
              _refreshPromise = null;
            }
          }
        }
      }

      if (!result.ok && result.error && String(result.error).includes('Messaging gateway offline')) {
        sendToTelegram(`⚠️ וואטסאפ אופליין! פעולה: ${action}`);
        return {
          ok: false,
          error: '⚠️ שגיאת תקשורת: גשר הוואטסאפ המקומי לא זמין. וודא שה-Tunnel (ngrok) פעיל והכתובת מעודכנת בהגדרות.',
          error_code: 'GATEWAY_OFFLINE',
        };
      }

      return result;
    } catch (e) {
      if (text.includes('<!DOCTYPE html>') || text.includes('<html')) {
        sendToTelegram(`🔥 שרת גוגל עמוס/כשל (HTML Error Response)`);
        return { ok: false, error: 'השרת עמוס מדי כרגע, אנא נסה שוב בעוד מספר רגעים.', error_code: 'SERVER_BUSY_HTML' };
      }
      return { ok: false, error: 'תגובה לא תקינה מהשרת', error_code: 'PARSE_ERROR' };
    }
  } catch (error: any) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError' || error.message === 'TIMEOUT') {
      return { ok: false, error: 'הבקשה ארכה מדי. אנא בדוק את החיבור לאינטרנט.' };
    }
    const errMsg = error.message || 'Error occurred';
    if (!errMsg.includes('AbortError')) {
      sendToTelegram(`🔌 שגיאת תקשורת קריטית: ${errMsg}`);
    }
    return { ok: false, error: 'בעיה בתקשורת לשרת.' };
  }
};

/* ===============================
   Admin & Core Infrastructure
================================ */

// Core search address utility remains in api.ts as it might be used across components
export const searchAddress = (q: string, lat?: number, lon?: number) =>
  sendToBackend<{ display_name: string, lat: string, lon: string }[]>('searchAddress', { q, lat, lon });

export const getBridgeStatus = async (bridgeUrl: string, apiKey: string, retries: number = 2): Promise<ApiResponse<any>> => {
  if (!bridgeUrl) return { ok: false, error: 'No Bridge URL' };

  const cleanUrl = bridgeUrl.replace(/\/$/, '');

  // Utility: cross-browser timeout (AbortSignal.timeout not universal)
  const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
    Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT')), ms)
      ) as Promise<T>,
    ]);

  // Try proxy-based approach first
  try {
    const res = await sendToBackend<any>('proxyBridgeStatus', { bridgeUrl: cleanUrl, apiKey });
    if (res && res.ok) return res;
    if (res && res.error && String(res.error).includes('CORS')) {
      return { ok: false, error: 'גשר לא זמין (בעיה בחיבור)' };
    }
  } catch (proxyErr) {
    console.warn('Proxy bridge check failed, trying direct fetch:', proxyErr);
  }

  // Fallback: direct fetch with manual timeout
  try {
    const response = await withTimeout(
      fetch(`${cleanUrl}/status`, {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        mode: 'cors',
      }),
      5000
    );

    if (!response.ok) {
      if (response.status === 401) return { ok: false, error: 'Unauthorized: Missing API Key' };
      if (response.status === 403) return { ok: false, error: 'Unauthorized: Invalid API Key' };
      if (response.status >= 500) return { ok: false, error: 'שרת גשר כבוי או לא זמין' };
      return { ok: false, error: `Bridge Error: ${response.status}` };
    }

    const json: any = await response.json();
    if (json && typeof json === 'object') {
      if (json.ok === true && json.data) return json;
      if (json.success === true) return { ok: true, data: json };
    }
    return { ok: false, error: 'Invalid Bridge response' };
  } catch (error: any) {
    const errMsg = error?.message || String(error);
    
    // Check for CORS-related errors
    if (errMsg.includes('CORS') || errMsg.includes('cors') || errMsg.includes('cross-origin')) {
      return { ok: false, error: 'CORS Block: גשר חיצוני לא זמין (בעיית CORS)' };
    }
    
    // Check for timeout
    if (errMsg.includes('timeout') || errMsg.includes('Timeout')) {
      if (retries > 0) {
        console.warn(`Bridge timeout, retrying (${retries} left)`);
        await new Promise(r => setTimeout(r, 1000));
        return getBridgeStatus(bridgeUrl, apiKey, retries - 1);
      }
      return { ok: false, error: 'Bridge Timeout: שרת לא מגיב' };
    }
    
    // Generic error
    console.error("Bridge Status Error:", error);
    return { ok: false, error: 'שגיאת תקשורת עם השרת - וודא שה-URL תקין' };
  }
};

/**
 * Fetches status for both Local and Render bridges simultaneously with timeout protection.
 */
export const getBothBridgeStatuses = async (localUrl: string, renderUrl: string, apiKey: string) => {
  // Wrap each call with timeout to prevent hanging
  const withTimeout = (promise: Promise<any>, timeoutMs: number = 8000) => {
    return Promise.race([
      promise,
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Bridge check timeout')), timeoutMs)
      )
    ]);
  };

  const [localRes, renderRes] = await Promise.allSettled([
    localUrl ? withTimeout(getBridgeStatus(localUrl, apiKey)) : Promise.resolve({ ok: false, error: 'לא הוגדר URL מקומי' }),
    renderUrl ? withTimeout(getBridgeStatus(renderUrl, apiKey)) : Promise.resolve({ ok: false, error: 'לא הוגדר URL לענן' })
  ]);

  return {
    local: localRes.status === 'fulfilled' ? localRes.value : { ok: false, error: 'Bridge check failed' },
    render: renderRes.status === 'fulfilled' ? renderRes.value : { ok: false, error: 'Bridge check failed' }
  };
};


/**
 * Fetch and apply Firebase Custom Token for the current session
 */
export const initializeFirebaseSession = async (token?: string) => {
  try {
    const sessionToken = token || localStorage.getItem('taxi_auth_token') || localStorage.getItem('taxi_driver_token') || localStorage.getItem('taxi_passenger_token');
    if (!sessionToken) return;

    const res = await sendToBackend<{ token: string }>('getFirebaseToken', {}, { token: sessionToken });
    if (res.ok && res.data?.token) {
      const { authenticateFirebase } = await import('../firebase-config');
      await authenticateFirebase(res.data.token);
    }
  } catch (e) {
    console.warn('Silent failure on Firebase session init', e);
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    // Delay slightly so auth states settle
    setTimeout(async () => {
      try {
        const { getAuth } = await import('firebase/auth');
        const auth = getAuth();
        // Only init session if no Firebase user already authenticated
        if (!auth.currentUser) {
          initializeFirebaseSession();
        }
      } catch {
        // Fallback: always try to init if auth import fails
        initializeFirebaseSession();
      }
    }, 1000);
  });
}
