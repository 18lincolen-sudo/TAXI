import { getRenderUrl, sendToBackend } from './api';

export type WhatsAppLoginRole = 'driver' | 'passenger';

export interface WhatsAppLoginSession {
  sessionId: string;
  waLink: string;
  expiresAt: string;
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

async function bridgeRequest<T>(path: string, payload: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const baseUrl = getRenderUrl().replace(/\/+$/, '');
  if (!baseUrl) throw new Error('שירות ההתחברות בוואטסאפ אינו זמין');

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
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
  const result = await bridgeRequest<{
    sessionId: string;
    waLink: string;
    expiresAt: string;
  }>('/whatsapp-auth/start', { phone, role });

  let link: URL;
  try {
    link = new URL(result.waLink);
  } catch {
    throw new Error('התקבל קישור התחברות לא תקין');
  }
  if (
    !SESSION_ID_PATTERN.test(result.sessionId) ||
    link.protocol !== 'https:' ||
    link.hostname !== 'wa.me' ||
    !/^\d{10,15}$/.test(link.pathname.slice(1)) ||
    !link.searchParams.get('text')?.startsWith('TAXIPRO LOGIN ')
  ) {
    throw new Error('התקבל קישור התחברות לא תקין');
  }

  return { sessionId: result.sessionId, waLink: link.toString(), expiresAt: result.expiresAt };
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

export async function waitForWhatsAppLogin(sessionId: string, signal: AbortSignal): Promise<void> {
  const expiresAt = Date.now() + 5 * 60 * 1000;
  while (Date.now() < expiresAt) {
    const status = await getWhatsAppLoginStatus(sessionId, signal);
    if (status === 'verified') return;
    if (status === 'expired') throw new Error('פג תוקף בקשת ההתחברות. יש להתחיל מחדש.');
    await wait(3000, signal);
  }
  throw new Error('פג תוקף בקשת ההתחברות. יש להתחיל מחדש.');
}

export async function completeWhatsAppLogin<T>(sessionId: string, role: WhatsAppLoginRole, name?: string) {
  return sendToBackend<T>('completeWhatsAppLogin', { sessionId, role, name });
}
