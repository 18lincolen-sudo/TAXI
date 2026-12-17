import { getRenderUrlFromSettings, sendToBackend } from './api';

export type WhatsAppLoginRole = 'driver' | 'passenger';

export interface WhatsAppLoginSession {
  sessionId: string;
  expiresAt: string;
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

class BridgeConnectionError extends Error {}

/** The bridge host sleeps when idle; its first response can take far longer than a normal request. */
const START_TIMEOUT_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;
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
 * Remember a login that is waiting for its code, so it can be resumed if the
 * browser reloads while the user is checking WhatsApp for the code.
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

async function bridgeRequest<T>(
  path: string,
  payload: Record<string, string>,
  signal?: AbortSignal,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<T> {
  const baseUrl = (await getRenderUrlFromSettings()).replace(/\/+$/, '');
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
      throw new BridgeConnectionError('שירות ההתחברות בוואטסאפ לא הגיב בזמן');
    }
    if (error instanceof TypeError) {
      throw new BridgeConnectionError('לא ניתן להתחבר לשירות ההתחברות בוואטסאפ');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', abortRequest);
  }
}

export async function startWhatsAppLogin(phone: string, role: WhatsAppLoginRole): Promise<WhatsAppLoginSession> {
  const payload: Record<string, string> = { phone, role };
  let result: { sessionId: string; expiresAt: string; delivery?: string };
  try {
    result = await bridgeRequest<{
      sessionId: string;
      expiresAt: string;
      delivery?: string;
    }>('/whatsapp-auth/start', payload, undefined, START_TIMEOUT_MS);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/not registered on whatsapp/i.test(message)) {
      throw new Error('המספר שהוזן אינו מחובר לחשבון WhatsApp.');
    }
    if (/could not send whatsapp verification code|whatsapp login account is offline|too many whatsapp login attempts/i.test(message)) {
      throw new Error('לא ניתן לשלוח קוד אימות כרגע. נסו שוב בעוד מספר דקות.');
    }
    throw error;
  }

  if (!SESSION_ID_PATTERN.test(result.sessionId) || !Number.isFinite(Date.parse(result.expiresAt))) {
    throw new Error('התקבל מזהה אימות לא תקין');
  }
  if (result.delivery !== 'sent') {
    throw new Error('שרת ה-WhatsApp לא אישר שליחת קוד אימות. נסו שוב בעוד רגע.');
  }
  return { sessionId: result.sessionId, expiresAt: result.expiresAt };
}

export async function verifyWhatsAppLoginOtp(sessionId: string, code: string): Promise<void> {
  if (!SESSION_ID_PATTERN.test(sessionId)) throw new Error('בקשת האימות אינה תקינה');
  if (!/^\d{8}$/.test(code)) throw new Error('יש להזין את קוד האימות בן 8 הספרות');
  try {
    await bridgeRequest('/whatsapp-auth/verify', { sessionId, code });
  } catch (error) {
    let verificationError: unknown = error;
    if (error instanceof BridgeConnectionError) {
      await new Promise(resolve => setTimeout(resolve, 300));
      try {
        await bridgeRequest('/whatsapp-auth/verify', { sessionId, code });
        return;
      } catch (retryError) {
        verificationError = retryError;
      }
    }

    const message = verificationError instanceof Error ? verificationError.message : '';
    if (/too many whatsapp code attempts/i.test(message)) {
      throw new Error('בוצעו יותר מדי ניסיונות אימות. נסו שוב מאוחר יותר.');
    }
    if (verificationError instanceof BridgeConnectionError) {
      throw new Error('לא הצלחנו להתחבר לשרת אימות WhatsApp. הקוד נשמר; בדקו את החיבור ונסו שוב ללא בקשת קוד חדש.');
    }
    throw verificationError;
  }
}

export async function confirmWhatsAppApprovalLink(sessionId: string, token: string): Promise<void> {
  try {
    await bridgeRequest('/whatsapp-auth/confirm', { sessionId, token });
  } catch (error) {
    if (error instanceof Error && /approval link is invalid or expired/i.test(error.message)) {
      throw new Error('קישור ההתחברות אינו תקין או שפג תוקפו. הקישור חד־פעמי ותקף ל־5 דקות; חזרו למסך ההתחברות ובקשו קוד חדש.');
    }
    throw error;
  }
}

export async function completeWhatsAppLogin<T>(sessionId: string, role: WhatsAppLoginRole, name?: string) {
  return sendToBackend<T>('completeWhatsAppLogin', {
    sessionId,
    role,
    name,
    idempotencyKey: `whatsapp-login:${role}:${sessionId}`
  });
}
