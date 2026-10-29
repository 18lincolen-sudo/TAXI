import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setDriverLogin } from '../store/slices/authSlice';
import { DEFAULT_WEBAPP_URL, sendToBackend } from '../services/api';
import { completeWhatsAppLogin, startWhatsAppLogin, waitForWhatsAppLogin, WhatsAppLoginSession } from '../services/whatsappLogin';
import { DRIVER_ROUTES } from '../config/routes';
import { Car, Phone, Loader2, AlertCircle, ArrowRight } from 'lucide-react';
import { normalizePhone, isValidPhone } from '../utils/phone';
import { useMasterContent } from '../services/masterContent';

declare global {
  interface Window {
    google: any;
  }
}

export const DriverLogin: React.FC<{ onLogin?: () => void }> = ({ onLogin }) => {
  const masterContent = useMasterContent('driver');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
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
  const [error, setError] = useState('');

  const navigateAfterLogin = () => {
    const from = (location.state as any)?.from;
    const destination = from?.pathname
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : DRIVER_ROUTES.portal;
    navigate(destination, { replace: true });
  };

  useEffect(() => {
    // Initialize Google Login
    const initializeGoogle = () => {
      if (window.google) {
        window.google.accounts.id.initialize({
          client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID || "758823580836-u6fdtq8kjefh97n464r48ve48stepikc.apps.googleusercontent.com",
          callback: handleGoogleCallback
        });
        window.google.accounts.id.renderButton(
          document.getElementById("googleBtn"),
          { theme: "outline", size: "large", width: "100%", text: "continue_with" }
        );
      }
    };

    const interval = setInterval(() => {
      if (window.google) {
        initializeGoogle();
        clearInterval(interval);
      }
    }, 500);

    return () => clearInterval(interval);
  }, []);

  const handleGoogleCallback = async (response: any) => {
    setIsLoading(true);
    setError('');
    try {
      const res = await sendToBackend('loginWithGoogle', {
        type: 'driver',
        idToken: response.credential
      });

      if (res.ok && res.data) {
        const data = res.data as any;
        dispatch(setDriverLogin({ token: data.token, driverId: data.driverId }));
        if (onLogin) onLogin();
        navigateAfterLogin();
      } else {
        setError(res.error || 'שגיאה בהתחברות עם גוגל');
      }
    } catch (err) {
      console.error(err);
      setError('תקלה באימות גוגל');
    } finally {
      setIsLoading(false);
    }
  };

  const [isApiReady, setIsApiReady] = useState<boolean | null>(null);

  useEffect(() => {
    const storedUrl = localStorage.getItem('taxi_app_script_url');
    const url = storedUrl || DEFAULT_WEBAPP_URL;
    setIsApiReady(!!url && url.startsWith('https://'));
  }, []);

  const handleStartWhatsAppLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidPhone(phone)) {
      setError('מספר טלפון לא תקין');
      return;
    }

    const whatsappWindow = window.open('about:blank', '_blank');
    if (!whatsappWindow) {
      setError('יש לאפשר פתיחת חלונות כדי להמשיך לוואטסאפ');
      return;
    }

    setIsLoading(true);
    setError('');
    try {
      const session = await startWhatsAppLogin(normalizePhone(phone), 'driver');
      whatsappWindow.opener = null;
      whatsappWindow.location.href = session.waLink;
      setAuthSession(session);
      setStep('whatsapp');
    } catch (error) {
      whatsappWindow.close();
      setError(error instanceof Error ? error.message : 'שגיאה בהתחברות לוואטסאפ');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!authSession) return;
    const controller = new AbortController();
    setIsLoading(true);
    setError('');
    void (async () => {
      try {
        await waitForWhatsAppLogin(authSession.sessionId, controller.signal);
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
        setAuthSession(null);
        if (onLogin) onLogin();
        navigateAfterLogin();
      } catch (error) {
        if (controller.signal.aborted) return;
        setAuthSession(null);
        setStep('phone');
        const message = error instanceof Error ? error.message : 'תקלה באימות וואטסאפ';
        setError(message.toLowerCase().includes('pending') ? 'פנה למנהל המרכזייה לאישור חשבונך' : message);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [authSession?.sessionId]);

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
              <p className="text-xs opacity-70">פורטל נהגים</p>
            </div>
          </div>
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] opacity-70">{masterContent['login.hero.eyebrow'] ?? 'הדרך שלך מתחילה כאן'}</p>
            <h1 className="max-w-sm text-4xl font-black leading-tight lg:text-5xl">{masterContent['login.hero.title'] ?? <>כל הנסיעות.<br />במקום אחד.</>}</h1>
            <p className="mt-5 max-w-sm text-sm leading-7 opacity-75">{masterContent['login.hero.description'] ?? 'התחבר כדי לנהל נסיעות, לבדוק הכנסות ולהישאר מעודכן בזמן אמת.'}</p>
          </div>
          <p className="text-xs opacity-60">מערכת נהגים מאובטחת · TAXIPRO</p>
        </div>

        <div className="driver-auth-form-panel p-6 sm:p-10 lg:p-12">
        <Link to="/" className="driver-auth-back absolute top-6 left-6 text-gray-400 hover:text-slate-900 transition" aria-label="חזרה">
          <ArrowRight size={20} />
        </Link>

        <div className="text-center mb-8 md:text-right">
           <div className="driver-brand-mark w-14 h-14 bg-gold-500/10 rounded-2xl flex items-center justify-center mx-auto mb-4 md:hidden">
            <Car className="text-gold-300 w-7 h-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">ברוכים השבים</h1>
          <p className="text-slate-500 mt-2 text-sm">התחברות מאובטחת לפורטל הנהגים</p>
          {!isApiReady && isApiReady !== null && (
            <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-amber-800 text-xs text-right">
              <AlertCircle size={16} className="shrink-0" />
              <span>שגיאה: הגדרת שרת (Script URL) חסרה. אנא פנה למנהל המערכת.</span>
            </div>
          )}
        </div>

        {step === 'phone' ? (
          <div key="phone-step" className="driver-login-step space-y-6">
            <form onSubmit={handleStartWhatsAppLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">טלפון נייד</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none" />
                  <input
                    type="tel"
                    name="phone"
                    dir="ltr"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    className="w-full h-12 pl-11 pr-4 text-left border border-slate-200 rounded-xl bg-white focus:ring-4 focus:ring-gold-500/15 focus:border-gold-500 outline-none transition-colors"
                    placeholder="050-1234567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              {error && <div className="text-red-500 text-sm bg-red-50 p-2 rounded-lg flex items-center gap-2"><AlertCircle size={16} />{error}</div>}

              <button
                type="submit"
                disabled={isLoading || !phone}
                className="w-full min-h-12 bg-gold-500 text-midnight-950 font-bold py-3 rounded-xl hover:bg-gold-400 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="animate-spin" /> : 'התחברות מהירה בוואטסאפ'}
              </button>
            </form>

            <div className="relative">
              <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-gray-200"></span></div>
              <div className="relative flex justify-center text-xs uppercase"><span className="bg-white px-2 text-gray-500">או</span></div>
            </div>

            <div id="googleBtn" className="w-full flex justify-center"></div>
          </div>
        ) : (
          <div key="whatsapp-step" className="driver-login-step space-y-5">
            <p className="text-sm text-slate-600 text-center">
              שלחו את ההודעה המוכנה מחשבון הוואטסאפ שמספרו הוזן. לאחר האימות נחזיר אתכם לפורטל אוטומטית.
            </p>
            {authSession && (
              <a
                href={authSession.waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-12 bg-gold-500 text-midnight-950 font-bold py-3 rounded-xl flex items-center justify-center"
              >
                פתיחת וואטסאפ ושליחת הודעת אימות
              </a>
            )}
            {error && <div role="alert" className="text-red-700 text-sm bg-red-50 p-3 rounded-lg flex items-center gap-2"><AlertCircle size={16} />{error}</div>}
            <button
              type="button"
              onClick={() => { setAuthSession(null); setStep('phone'); setError(''); }}
              className="w-full text-slate-600 text-sm hover:underline"
            >
              ביטול ושינוי מספר טלפון
            </button>
          </div>
        )}

        <div className="mt-8 text-center text-xs">
          <p className="text-gray-400">לא רשום? <Link to="/register-driver" className="font-bold text-amber-700 hover:underline">לחץ כאן להרשמה מהירה</Link></p>
        </div>
        </div>
      </div>
    </div>
  );
};
