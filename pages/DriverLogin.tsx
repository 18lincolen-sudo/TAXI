import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setDriverLogin } from '../store/slices/authSlice';
import { requestOTP, verifyOTP } from '../services/driverApi';
import { DEFAULT_WEBAPP_URL, sendToBackend } from '../services/api';
import { DRIVER_ROUTES } from '../config/routes';
import { Car, Phone, Loader2, AlertCircle, ArrowRight } from 'lucide-react';
import { normalizePhone, isValidPhone } from '../utils/phone';

declare global {
  interface Window {
    google: any;
  }
}

export const DriverLogin: React.FC<{ onLogin?: () => void }> = ({ onLogin }) => {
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
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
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

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    if (!isValidPhone(phone)) {
      setError('מספר טלפון לא תקין');
      setIsLoading(false);
      return;
    }

    try {
      const resp = await requestOTP(phone);
      if (resp.ok) {
        setStep('otp');
      } else {
        setError(resp.error || 'שגיאה בשליחת הקוד');
      }
    } catch (err: any) {
      setError('שגיאה בשליחת קוד');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const response = await verifyOTP(phone, otp);

      if (response.ok && response.data) {
        const data = response.data as any;
        dispatch(setDriverLogin({ token: data.token, driverId: data.driverId }));
        
        const localPhone = normalizePhone(phone);
        localStorage.setItem('driver_phone', localPhone);

        if (onLogin) onLogin();
        navigateAfterLogin();
      } else {
        // TASK 5: Improve error message for unapproved drivers
        if (response.error?.includes('PENDING') || response.error?.includes('pending')) {
          setError('פנה למנהל המרכזייה לאישור חשבונך');
        } else {
          setError(response.error || 'קוד שגוי או פג תוקף');
        }
      }
    } catch (err: any) {
      setError('תקלה באימות הקוד');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="driver-auth-shell min-h-screen flex items-center justify-center bg-slate-100 p-4 font-heebo">
      <div className="driver-auth-card bg-white w-full max-w-md p-8 rounded-2xl shadow-xl border border-slate-200 relative">
        <Link to="/" className="absolute top-6 left-6 text-gray-400 hover:text-slate-900 transition">
          <ArrowRight />
        </Link>

        <div className="text-center mb-8">
           <div className="driver-brand-mark w-14 h-14 bg-gold-500/10 rounded-lg flex items-center justify-center mx-auto mb-4">
            <Car className="text-gold-300 w-7 h-7" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900">פורטל נהגים</h1>
          <p className="text-slate-500 mt-2 text-sm">הזדהות מאובטחת באמצעות וואטסאפ או גוגל</p>
          {!isApiReady && isApiReady !== null && (
            <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-amber-800 text-xs text-right">
              <AlertCircle size={16} className="shrink-0" />
              <span>שגיאה: הגדרת שרת (Script URL) חסרה. אנא פנה למנהל המערכת.</span>
            </div>
          )}
        </div>

        {step === 'phone' ? (
          <div key="phone-step" className="driver-login-step space-y-6">
            <form onSubmit={handleSendCode} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">טלפון נייד</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-3 text-slate-400 w-5 h-5" />
                  <input
                    type="tel"
                    name="phone"
                    dir="ltr"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    className="w-full h-11 pl-10 pr-3 text-left border border-white/10 rounded-md focus:ring-2 focus:ring-gold-500/20 focus:border-gold-500 outline-none transition-colors"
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
                className="w-full min-h-11 bg-gold-500 text-midnight-950 font-semibold py-2.5 rounded-md hover:bg-gold-400 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="animate-spin" /> : 'שלח קוד אימות בוואטסאפ'}
              </button>
            </form>

            <div className="relative">
              <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-gray-200"></span></div>
              <div className="relative flex justify-center text-xs uppercase"><span className="bg-white px-2 text-gray-500">או</span></div>
            </div>

            <div id="googleBtn" className="w-full flex justify-center"></div>
          </div>
        ) : (
          <form key="otp-step" onSubmit={handleVerifyCode} className="driver-login-step space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">קוד אימות (6 ספרות) שנשלח בוואטסאפ</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                className="w-full px-3 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition text-center text-2xl tracking-widest text-black"
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
              />
            </div>

            {error && <div className="text-red-500 text-sm bg-red-50 p-2 rounded-lg flex items-center gap-2"><AlertCircle size={16} />{error}</div>}

            <button
              type="submit"
              disabled={isLoading || otp.length !== 6}
              className="w-full bg-brand-yellow text-slate-900 font-bold py-3 rounded-lg hover:bg-yellow-500 transition shadow-md flex items-center justify-center gap-2 disabled:bg-slate-400"
            >
              {isLoading ? <Loader2 className="animate-spin" /> : 'אמת והתחבר'}
            </button>
            <button
              type="button"
              onClick={() => setStep('phone')}
              className="w-full text-slate-500 text-sm hover:underline"
            >
              שנה מספר טלפון
            </button>
          </form>
        )}

        <div className="mt-8 text-center text-xs">
          <p className="text-gray-400">לא רשום? <Link to="/register-driver" className="font-bold text-blue-600 hover:underline">לחץ כאן להרשמה מהירה</Link></p>
        </div>
      </div>
    </div>
  );
};
