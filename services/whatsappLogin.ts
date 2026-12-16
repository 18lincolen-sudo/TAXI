import { getRenderUrl, sendToBackend } from './api';

export type WhatsAppLoginRole = 'driver' | 'passenger';

export interface WhatsAppLoginSession {
  sessionId: string;
  waLink?: string;
  expiresAt: string;
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** The bridge host sleeps when idle; its first response can take far longer than a status poll. */
const START_TIMEOUT_MS = 30_000;
const STATUS_TIMEOUT_MS = 10_000;
/** A single dropped poll (flaky mobile network) must not cancel the whole login. */
const MAX_CONSECUTIVE_STATUS_FAILURES = 3;
const PENDING_LOGIN_KEY_PREFIX = 'taxi_pending_whatsapp_login_';

export interface PendingWhatsAppLogin {
  session: WhatsAppLoginSession;
  phone: string;
  name?: string;
  purpose?: 'login' | 'registration';
}

const isSessionExpired = (session: WhatsAppLoginSession): boolean => {
  const expiresAt = Date.parse(session.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= Date.now();
};

/**
 * Remember a login that is waiting for the WhatsApp message, so that the page
 * can keep waiting after the user comes back from WhatsApp, even if the
 * browser reloaded the tab in the meantime.
 */
export function savePendingWhatsAppLogin(role: WhatsAppLoginRole, pending: PendingWhatsAppLogin): void {
  try {
    sessionStorage.setItem(PENDING_LOGIN_KEY_PREFIX + role, JSON.stringify(pending));
  } catch {
    // Storage can be unavailable (private mode); the login still works without resume.
  }
}

export function loadPendingWhatsAppLogin(role: WhatsAppLoginRole): PendingWhatsAppLogin | null {
  try {
    const raw = sessionStorage.getItem(PENDING_LOGIN_KEY_PREFIX + role);
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingWhatsAppLogin;
    const session = pending?.session;
    if (
      !session ||
      typeof pending.phone !== 'string' ||
      (session.waLink !== undefined && typeof session.waLink !== 'string') ||
      !SESSION_ID_PATTERN.test(String(session.sessionId)) ||
      isSessionExpired(session)
    ) {
      sessionStorage.removeItem(PENDING_LOGIN_KEY_PREFIX + role);
      return null;
    }
    return pending;
  } catch {
    return null;
  }
}

export function clearPendingWhatsAppLogin(role: WhatsAppLoginRole): void {
  try {
    sessionStorage.removeItem(PENDING_LOGIN_KEY_PREFIX + role);
  } catch {
    // Nothing to clear.
  }
}

/**
 * On a phone browser WhatsApp should open from the current tab: a new tab
 * leaves the user on the wrong page when they come back, while the page that
 * is waiting for the verification sits hidden behind it. Desktop browsers and
 * the native app shell keep the separate window.
 */
export function shouldOpenWhatsAppInSameTab(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (capacitor?.isNativePlatform?.()) return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

async function bridgeRequest<T>(
  path: string,
  payload: Record<string, string>,
  signal?: AbortSignal,
  timeoutMs: number = STATUS_TIMEOUT_MS
): Promise<T> {
  const baseUrl = getRenderUrl().replace(/\/+$/, '');
  if (!baseUrl) throw new Error('שירות ההתחברות בוואטסאפ אינו זמין');

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const abortRequest = () => controller.abort();
  signal?.addEventListener('abort', abortRequest, { once: true });
  if (signal?.aborted) controller.abort();
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
      throw new Error(typeof result?.error === 'string' ? result.error : 'שגיאה בשירות ההתחברות בוואטסאפ');
    }
    return result as T;
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new Error('שירות ההתחברות בוואטסאפ לא הגיב בזמן');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', abortRequest);
  }
}

export async function startWhatsAppLogin(phone: string, role: WhatsAppLoginRole): Promise<WhatsAppLoginSession> {
  const payload: Record<string, string> = { phone, role };
  const result = await bridgeRequest<{
    sessionId: string;
    waLink?: string;
    expiresAt: string;
    delivery?: string;
  }>('/whatsapp-auth/start', payload, undefined, START_TIMEOUT_MS);

  if (!SESSION_ID_PATTERN.test(result.sessionId) || !Number.isFinite(Date.parse(result.expiresAt))) {
    throw new Error('התקבל מזהה אימות לא תקין');
  }

  // Older bridge versions send drivers a direct approval link instead of
  // returning a chat link. Keep their already-started sessions usable.
  if (!result.waLink && role === 'driver' && result.delivery === 'sent') {
    return { sessionId: result.sessionId, expiresAt: result.expiresAt };
  }

  let link: URL;
  try {
    link = new URL(result.waLink || '');
  } catch {
    throw new Error('התקבל קישור התחברות לא תקין');
  }
  if (
    link.protocol !== 'https:' ||
    link.hostname !== 'wa.me' ||
    !/^\d{10,15}$/.test(link.pathname.slice(1)) ||
    (
      !/^TAXIPRO LOGIN \d{6}$/.test(link.searchParams.get('text') || '') &&
      !/^TAXIPRO LOGIN [A-Za-z0-9_-]{43}$/.test(link.searchParams.get('text') || '')
    )
  ) {
    throw new Error('התקבל קישור התחברות לא תקין');
  }

  return { sessionId: result.sessionId, waLink: link.toString(), expiresAt: result.expiresAt };
}

export async function confirmWhatsAppApprovalLink(sessionId: string, token: string): Promise<void> {
  await bridgeRequest('/whatsapp-auth/confirm', { sessionId, token });
}

async function getWhatsAppLoginStatus(sessionId: string, signal: AbortSignal): Promise<'pending' | 'verified' | 'expired'> {
  const result = await bridgeRequest<{ status: 'pending' | 'verified' | 'expired' }>(
    '/whatsapp-auth/status',
    { sessionId },
    signal
  );
  if (!['pending', 'verified', 'expired'].includes(result.status)) {
    throw new Error('תשובת אימות לא תקינה מהשרת');
  }
  if (signal.aborted) throw new DOMException('Login cancelled', 'AbortError');
  return result.status;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Login cancelled', 'AbortError'));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      reject(new DOMException('Login cancelled', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function waitForWhatsAppLogin(
  sessionId: string,
  signal: AbortSignal,
  /** FE-11: Use the server's expiry time so the loop honours the server TTL, not just the client clock. */
  serverExpiresAt?: string
): Promise<void> {
  const parsedServer = serverExpiresAt ? Date.parse(serverExpiresAt) : NaN;
  // FE-11: Add a 5-second buffer so the client stops polling just before the server rejects.
  const expiresAt = Number.isFinite(parsedServer) ? parsedServer - 5000 : Date.now() + 5 * 60 * 1000;
  let consecutiveFailures = 0;
  while (Date.now() < expiresAt) {
    let status: 'pending' | 'verified' | 'expired' = 'pending';
    try {
      status = await getWhatsAppLoginStatus(sessionId, signal);
      consecutiveFailures = 0;
    } catch (error) {
      if (signal.aborted) throw error;
      consecutiveFailures += 1;
      if (consecutiveFailures >= MAX_CONSECUTIVE_STATUS_FAILURES) throw error;
    }
    if (status === 'verified') return;
    if (status === 'expired') throw new Error('פג תוקף בקשת ההתחברות. יש להתחיל מחדש.');
    await wait(3000, signal);
  }
  throw new Error('פג תוקף בקשת ההתחברות. יש להתחיל מחדש.');
}

export async function completeWhatsAppLogin<T>(sessionId: string, role: WhatsAppLoginRole, name?: string) {
  return sendToBackend<T>('completeWhatsAppLogin', { sessionId, role, name });
}
