import { STORAGE_KEYS } from '../../config/storageKeys';
import { normalizePhone } from '../../utils/phone';

/**
 * Minutes a driver has to settle the station commission after accepting a
 * ride. Single source for the success message and the payment countdown.
 */
export const PAYMENT_WINDOW_MINUTES = 10;

const termsKey = (phone: string) => STORAGE_KEYS.DRIVER_TERMS_ACCEPTED_PREFIX + normalizePhone(phone);

/** True when this phone number already accepted the terms on this device. */
export const hasAcceptedDriverTerms = (phone: string): boolean => {
    const normalized = normalizePhone(phone);
    if (normalized.length < 9) return false;
    try {
        return !!localStorage.getItem(termsKey(normalized));
    } catch {
        return false;
    }
};

/** Remember the acceptance (with its time) so the checkbox is not asked again. */
export const rememberDriverTerms = (phone: string): void => {
    const normalized = normalizePhone(phone);
    if (normalized.length < 9) return;
    try {
        localStorage.setItem(termsKey(normalized), new Date().toISOString());
    } catch {
        // Storage unavailable: the driver is simply asked again next time.
    }
};

/**
 * One idempotency key per user action. Keep the returned key in a ref and send
 * it again when the same action is retried, so the server can ignore repeats.
 */
export const createActionKey = (action: string): string => {
    const random = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return `web-${action}-${random}`;
};

/** Network failure, timeout or a busy server: the request can simply be retried. */
export const isSessionRejected = (response: { ok: boolean; error?: string; error_code?: string }): boolean => {
    if (response.ok) return false;
    const code = String(response.error_code || '').toUpperCase();
    if (['UNAUTHORIZED', 'INVALID_TOKEN', 'TOKEN_EXPIRED', 'SESSION_EXPIRED', 'MISSING_DRIVER_SESSION', 'DRIVER_NOT_ACTIVE', 'DRIVER_BLOCKED', 'NOT_REGISTERED', 'HTTP_401', 'HTTP_403'].includes(code)) {
        return true;
    }
    const message = String(response.error || '').toLowerCase();
    return /unauthori[sz]ed|invalid token|token expired|session expired|not registered|not active|blocked/.test(message)
        || /נדרשת התחברות|אינו מורשה|לא מורשה|פג תוקף ההתחברות|החשבון חסום|ממתין לאישור/.test(String(response.error || ''));
};

let audioContext: AudioContext | null = null;

const getAudioContextConstructor = (): typeof AudioContext | undefined => {
    if (typeof window === 'undefined') return undefined;
    return window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
};

/**
 * Browsers only allow sound after a user gesture. Call this from a tap/click
 * handler once; later offers can then play their tone without interaction.
 */
export const unlockDriverAudio = (): void => {
    try {
        const Ctor = getAudioContextConstructor();
        if (!Ctor) return;
        if (!audioContext) audioContext = new Ctor();
        if (audioContext.state === 'suspended') void audioContext.resume();
    } catch {
        audioContext = null;
    }
};

/** Two short rising beeps for a new ride offer. Silent if audio was never unlocked. */
export const playNewOfferTone = (): void => {
    const context = audioContext;
    if (!context || context.state !== 'running') return;
    try {
        [0, 0.24].forEach((offset, index) => {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            const start = context.currentTime + offset;
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(index === 0 ? 660 : 880, start);
            oscillator.connect(gain);
            gain.connect(context.destination);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
            oscillator.start(start);
            oscillator.stop(start + 0.22);
        });
    } catch {
        // A failed beep must never interrupt the driver's flow.
    }
};
