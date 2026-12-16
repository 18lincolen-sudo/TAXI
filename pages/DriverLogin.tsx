import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setDriverLogin } from '../store/slices/authSlice';
import { DEFAULT_WEBAPP_URL } from '../services/api';
import {
  clearPendingWhatsAppLogin,
  completeWhatsAppLogin,
  loadPendingWhatsAppLogin,
  savePendingWhatsAppLogin,
  startWhatsAppLogin,
  verifyWhatsAppLoginOtp,
  WhatsAppLoginSession
} from '../services/whatsappLogin';
import { DRIVER_ROUTES } from '../config/routes';
import { STORAGE_KEYS } from '../config/storageKeys';
import { Car, Phone, Loader2, AlertCircle, MessageCircle, UserPlus } from 'lucide-react';
import { normalizePhone, isValidPhone } from '../utils/phone';
import { useMasterContent } from '../services/masterContent';
import { DriverThemeToggle } from '../components/DriverThemeToggle';

declare global {
  interface Window {
    google: any;
  }
}

interface ReturnTarget {
  pathname?: string;
  search?: string;
  hash?: string;
}

const readStoredReturnTarget = (): ReturnTarget | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.DRIVER_LOGIN_RETURN);
    return raw ? JSON.parse(raw) as ReturnTarget : null;
  } catch {
    return null;
  }
};

export const DriverLogin: React.FC<{ onLogin?: () => void }> = ({ onLogin }) => {
  const masterContent = useMasterContent('driver');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { from?: ReturnTarget; notice?: string } | null;
  const [phone, setPhone] = useState(() => {
    const params = new URLSearchParams(location.search);
    const phoneFromLink = params.get('phone') || '';
    const savedPhone = localStorage.getItem('driver_phone') || '';

    for (const candidate of [phoneFromLink, savedPhone]) {
      const normalized = normalizePhone(candidate);
      if (normalized && isValidPhone(normalized)) return normalized;
    }

    return '';
  });
  const [step, setStep] = useState<'phone' | 'whatsapp'>('phone');
  const [authSession, setAuthSession] = useState<WhatsAppLoginSession | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [error, setError] = useState('');

  // The ride or payment screen that sent the driver here. Keep it across
  // reloads while the driver retrieves the code.
  useEffect(() => {
    const from = locationState?.from;
    if (!from?.pathname) return;
    try {
      sessionStorage.setItem(STORAGE_KEYS.DRIVER_LOGIN_RETURN, JSON.stringify({
        pathname: from.pathname,
        search: from.search || '',
        hash: from.hash || ''
      }));
    } catch {
      // Without storage the driver simply lands on the portal after login.
    }
  }, [locationState?.from?.pathname, locationState?.from?.search]);

  const navigateAfterLogin = () => {
    const from = locationState?.from?.pathname ? locationState.from : readStoredReturnTarget();
    try {
      sessionStorage.removeItem(STORAGE_KEYS.DRIVER_LOGIN_RETURN);
    } catch {
      // Nothing to clear.
    }
    const destination = from?.pathname && from.pathname !== DRIVER_ROUTES.login && from.pathname !== DRIVER_ROUTES.home
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : DRIVER_ROUTES.portal;
    navigate(destination, { replace: true });
  };

  // Resume a login that was waiting for its code after a browser reload.
  useEffect(() => {
    const pending = loadPendingWhatsAppLogin('driver');
    if (!pending || pending.purpose === 'registration') return;
    setPhone(pending.phone);
    setAuthSession(pending.session);
    setStep('whatsapp');
  }, []);

  const [isApiReady, setIsApiReady] = useState<boolean | null>(null);

  useEffect(() => {
    const storedUrl = localStorage.getItem('taxi_app_script_url');
    const url = storedUrl || DEFAULT_WEBAPP_URL;
    setIsApiReady(!!url && url.startsWith('https://'));
  }, []);

  const handleStartWhatsAppLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!isValidPhone(phone)) {
      setError('מספר הטלפון אינו תקין. הקלידו מספר נייד מלא, למשל 0501234567.');
      return;
    }

    setIsLoading(true);
    setError('');
    try {
      const normalizedPhone = normalizePhone(phone);
      const session = await startWhatsAppLogin(normalizedPhone, 'driver');
      savePendingWhatsAppLogin('driver', { session, phone: normalizedPhone, purpose: 'login' });
      setAuthSession(session);
      setOtpCode('');
      setStep('whatsapp');
    } catch (error) {
      clearPendingWhatsAppLogin('driver');
      setError(error instanceof Error ? error.message : 'שגיאה בהתחברות לוואטסאפ. נסו שוב.');
    } finally {
      setIsLoading(false);
    }
  };

  const cancelWhatsAppLogin = () => {
    clearPendingWhatsAppLogin('driver');
    setAuthSession(null);
    setOtpCode('');
    setStep('phone');
    setError('');
  };

  const handleVerifyWhatsAppCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!authSession || isVerifyingOtp) return;
    if (!/^\d{8}$/.test(otpCode)) {
      setError('יש להזין את קוד האימות בן 8 הספרות שנשלח אליך.');
      return;
    }

    setIsVerifyingOtp(true);
    setError('');
    try {
      await verifyWhatsAppLoginOtp(authSession.sessionId, otpCode);
      const response = await completeWhatsAppLogin<{
        token: string;
        driverId: string;
        driver_id?: string;
        phone: string;
      }>(authSession.sessionId, 'driver');
      if (!response.ok || !response.data?.token || !(response.data.driverId || response.data.driver_id)) {
        throw new Error(response.error || 'לא ניתן להשלים את התחברות הנהג');
      }
      const data = response.data;
      dispatch(setDriverLogin({
        token: data.token,
        driverId: data.driverId || data.driver_id || ''
      }));
      const verifiedPhone = normalizePhone(data.phone);
      if (isValidPhone(verifiedPhone)) localStorage.setItem('driver_phone', verifiedPhone);
      clearPendingWhatsAppLogin('driver');
      setAuthSession(null);
      setOtpCode('');
      if (onLogin) onLogin();
      navigateAfterLogin();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'תקלה באימות וואטסאפ';
      if (message.toLowerCase().includes('pending')) {
        clearPendingWhatsAppLogin('driver');
        setAuthSession(null);
        setOtpCode('');
        setStep('phone');
        setError('החשבון שלך עדיין ממתין לאישור התחנה. פנו למנהל התחנה לאישור החשבון.');
      } else {
        setError(message);
      }
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  return (
    <div className="driver-auth-shell min-h-screen flex items-center justify-center bg-slate-100 p-4 sm:p-6 font-heebo">
      <div className="driver-auth-card bg-white w-full max-w-5xl rounded-2xl shadow-xl border border-slate-200 relative overflow-hidden">
        <div className="driver-auth-brand-panel hidden md:flex flex-col justify-between p-10 lg:p-12">
          <div className="flex items-center gap-3">
            <div className="driver-brand-mark w-12 h-12 rounded-2xl flex items-center justify-center">
              <Car className="w-6 h-6" />
            </div>
            <div>
              <p className="font-black tracking-[0.16em]">TAXIPRO</p>
              <p className="text-sm opacity-70">פורטל נהגים</p>
            </div>
          </div>
          <div>
            <p className="mb-3 text-sm font-bold opacity-70">{masterContent['login.hero.eyebrow'] ?? 'הדרך שלך מתחילה כאן'}</p>
            <h1 className="max-w-sm text-4xl font-black leading-tight lg:text-5xl">{masterContent['login.hero.title'] ?? <>כל הנסיעות.<br />במקום אחד.</>}</h1>
            <p className="mt-5 max-w-sm text-base leading-7 opacity-75">{masterContent['login.hero.description'] ?? 'התחבר כדי לנהל נסיעות, לבדוק הכנסות ולהישאר מעודכן בזמן אמת.'}</p>
            <img
              src="/branding/taxipro-station-campaign.png"
              alt="קמפיין TAXIPRO לנהגים בתחנת מוניות בישראל"
              className="mt-7 w-full rounded-2xl border border-white/20 object-cover shadow-xl"
              loading="lazy"
              decoding="async"
            />
          </div>
          <p className="text-sm opacity-60">מערכת נהגים מאובטחת · TAXIPRO</p>
        </div>

        <div className="driver-auth-form-panel p-6 sm:p-10 lg:p-12">
          <div className="driver-login-topline">
            <DriverThemeToggle />
          </div>

          <div className="text-center mb-8 md:text-right">
            <div className="driver-brand-mark w-14 h-14 bg-gold-500/10 rounded-2xl flex items-center justify-center mx-auto mb-4 md:hidden">
              <Car className="text-gold-300 w-7 h-7" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
              {step === 'phone' ? 'כניסה לאזור הנהג' : 'נשאר רק לאשר את המספר'}
            </h1>
            <p className="driver-login-lead">
              {step === 'phone'
                ? 'מקלידים מספר טלפון ונקבל אליו קוד אימות ב-WhatsApp.'
                : `הזינו את קוד 8 הספרות שנשלח ב-WhatsApp למספר המסתיים ב-${phone.slice(-4)}.`}
            </p>
            {locationState?.notice && step === 'phone' && !error && (
              <p className="driver-login-notice" role="status"><AlertCircle size={18} aria-hidden="true" />{locationState.notice}</p>
            )}
            {!isApiReady && isApiReady !== null && (
              <p className="driver-login-notice" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                המערכת אינה מוגדרת במכשיר הזה. פנו למנהל התחנה.
              </p>
            )}
          </div>

          <img
            src="/branding/taxipro-station-campaign.png"
            alt="קמפיין TAXIPRO לנהגים בתחנת מוניות בישראל"
            className="mb-6 max-h-44 w-full rounded-xl border border-slate-200 object-cover md:hidden"
            loading="lazy"
            decoding="async"
          />

          {step === 'phone' ? (
            <div key="phone-step" className="driver-login-step">
              <form onSubmit={handleStartWhatsAppLogin} className="tp-action-stack" noValidate>
                <div>
                  <label htmlFor="driver-login-phone" className="driver-field-label">מספר הטלפון שלך</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none" aria-hidden="true" />
                    <input
                      id="driver-login-phone"
                      type="tel"
                      name="phone"
                      dir="ltr"
                      inputMode="tel"
                      autoComplete="tel"
                      aria-invalid={!!error}
                      aria-describedby={error ? 'driver-login-error' : undefined}
                      className="driver-login-input w-full pl-11 pr-4 text-left border border-slate-200 rounded-xl bg-white outline-none transition-colors"
                      placeholder="0501234567"
                      value={phone}
                      onChange={(e) => { setPhone(e.target.value); if (error) setError(''); }}
                    />
                  </div>
                  {error && (
                    <p id="driver-login-error" role="alert" className="tp-field-error"><AlertCircle size={18} aria-hidden="true" />{error}</p>
                  )}
                </div>

                <button type="submit" disabled={isLoading} className="tp-cta tp-cta--go">
                  {isLoading
                    ? <><Loader2 className="animate-spin" size={22} aria-hidden="true" /> מכינים קוד אימות…</>
                    : <><MessageCircle size={22} aria-hidden="true" /> שליחת קוד ב-WhatsApp</>}
                </button>

                <Link to={DRIVER_ROUTES.register} className="tp-action-secondary">
                  <UserPlus size={20} aria-hidden="true" /> נהג חדש? הרשמה
                </Link>
              </form>
            </div>
          ) : (
            <form key="whatsapp-step" onSubmit={handleVerifyWhatsAppCode} className="driver-login-step tp-action-stack">
              <label htmlFor="driver-login-otp" className="driver-field-label">קוד אימות</label>
              <input
                id="driver-login-otp"
                type="text"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                pattern="[0-9]{8}"
                value={otpCode}
                onChange={(event) => {
                  setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 8));
                  if (error) setError('');
                }}
                aria-invalid={!!error}
                aria-describedby={error ? 'driver-login-error' : undefined}
                className="driver-login-input w-full text-center tracking-[0.35em] border border-slate-200 rounded-xl bg-white outline-none"
                placeholder="00000000"
              />
              {error && <p id="driver-login-error" role="alert" className="tp-field-error"><AlertCircle size={18} aria-hidden="true" />{error}</p>}
              <button type="submit" disabled={isVerifyingOtp} className="tp-cta tp-cta--go">
                {isVerifyingOtp
                  ? <><Loader2 className="animate-spin" size={22} aria-hidden="true" /> מאמתים…</>
                  : 'אימות והתחברות'}
              </button>
              <button type="button" onClick={cancelWhatsAppLogin} className="tp-action-quiet">
                ביטול ושינוי מספר טלפון
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
