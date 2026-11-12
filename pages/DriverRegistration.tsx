import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { sendToBackend } from '../services/driverApi';
import { User, Phone, MapPin, CheckCircle, AlertCircle, Send, ChevronDown, Loader2, Zap, ArrowRight, Check } from 'lucide-react';
import { ISRAEL_DISTRICTS } from '../locations';
import { normalizePhone, isValidPhone } from '../utils/phone';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Checkbox } from '../components/ui/Checkbox';
import { DRIVER_ROUTES } from '../config/routes';
import { DriverStatePanel } from '../components/DriverStatePanel';

const driverSchema = z.object({
  driverName: z.string().min(2, 'שם מלא חייב להכיל לפחות 2 תווים'),
  phone: z.string().min(9, 'מספר טלפון חייב להכיל לפחות 9 ספרות').refine((val) => isValidPhone(val), {
    message: 'מספר הטלפון אינו תקין. נא להזין מספר נייד ישראלי (05...) או מספר בינלאומי תקין.'
  }),
  serviceArea: z.string().min(1, 'חובה לבחור אזור שירות'),
  licenseNumber: z.string().min(5, 'מספר רישיון לא תקין'),
  taxiPlateNumber: z.string().min(6, 'מספר כובע/לוחית לא תקין'),
  telegramId: z.string().optional(),
  telegramUsername: z.string().optional(),
  orderId: z.string().optional(),
  hasConsented: z.boolean().refine(val => val === true, {
    message: 'חובה לאשר את תנאי השימוש ומדיניות הפרטיות'
  })
});

type DriverForm = z.infer<typeof driverSchema>;

export const DriverRegistration: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'idle' | 'success' | 'checking'>('idle');
  const [serverError, setServerError] = useState('');
  const registrationRequestId = useRef<string | null>(null);

  // Flags to track if data truly came from the system (URL)
  const [isPhoneSystemSource, setIsPhoneSystemSource] = useState(false);
  const [isTelegramSystemSource, setIsTelegramSystemSource] = useState(false);

  const { register, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = useForm<DriverForm>({
    resolver: zodResolver(driverSchema),
    defaultValues: {
      driverName: searchParams.get('name') ? decodeURIComponent(searchParams.get('name')!) : '',
      phone: searchParams.get('phone') || '',
      serviceArea: '',
      licenseNumber: '',
      taxiPlateNumber: '',
      telegramId: searchParams.get('telegramId') || '',
      telegramUsername: searchParams.get('username') || '',
      orderId: searchParams.get('orderId') || '',
      hasConsented: false
    }
  });

  const watchedPhone = watch('phone');
  const watchedTelegramId = watch('telegramId');
  const orderId = searchParams.get('orderId');

  // Effect to determine source of data (System vs Manual)
  useEffect(() => {
    const urlPhone = searchParams.get('phone');
    const urlTg = searchParams.get('telegramId');

    if (urlPhone && urlPhone === watchedPhone) {
      setIsPhoneSystemSource(true);
    } else {
      setIsPhoneSystemSource(false);
    }

    if (urlTg && urlTg === watchedTelegramId) {
      setIsTelegramSystemSource(true);
    } else {
      setIsTelegramSystemSource(false);
    }
  }, [watchedPhone, watchedTelegramId, searchParams]);

  // SMART AUTH CHECK - with loading delay for better UX
  useEffect(() => {
    const checkExistingDriver = async () => {
      if (!orderId) return;
      const journeyToken = localStorage.getItem('taxi_ride_journey_token') || '';
      if (journeyToken && localStorage.getItem('taxi_ride_journey_order') === orderId) return;

      const savedPhone = localStorage.getItem('driver_phone');
      // If we have a saved phone, and we didn't arrive here with a specific phone in URL to override it
      if (savedPhone && !searchParams.get('phone')) {
        setStatus('checking');
        setTimeout(() => {
          navigate(`/accept-ride?orderId=${orderId}`);
        }, 500);
      }
    };
    checkExistingDriver();
  }, [orderId, navigate, searchParams]);

  const onSubmit = async (data: DriverForm) => {
    setStatus('idle');
    setServerError('');

    const normalized = normalizePhone(data.phone);

    try {
      const action = data.orderId ? 'registerDriverAndAssignOrder' : 'registerDriverSelf';
      if (!registrationRequestId.current) {
        const random = typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        registrationRequestId.current = `driver-registration-${random}`;
      }

      // Ensure normalized phone is sent
      const payload = {
        ...data,
        phone: normalized,
        inviteToken: searchParams.get('inviteToken') || '',
        idempotencyKey: registrationRequestId.current
      };
      const journeyToken = localStorage.getItem('taxi_ride_journey_token') || '';
      const res = await sendToBackend(action, payload, journeyToken
        ? { token: journeyToken }
        : undefined);

      if (res.ok) {
        // Save normalized phone to ensure consistency
        localStorage.setItem('driver_phone', normalized);
        // [FIX] Save driver token + id so downstream pages (AcceptRide, CompleteRide) can authenticate
        const resData = (res as any).data || {};
        if (resData.token) {
          localStorage.setItem('taxi_driver_token', resData.token);
        }
        if (resData.driver_id) {
          localStorage.setItem('taxi_driver_id', resData.driver_id);
        }
        localStorage.removeItem('taxi_ride_journey_token');
        localStorage.removeItem('taxi_ride_journey_order');

        // Assignment already succeeded for invited registrations and the
        // one-time invite was invalidated, so show the completion state.
        setStatus('success');
      } else {
        setServerError(res.error || 'שגיאה בהרשמה');
      }
    } catch (err) {
      setServerError('שגיאת תקשורת');
    }
  };

  const handleClose = () => {
    try {
      if ((window as any).Telegram?.WebApp) {
        (window as any).Telegram.WebApp.close();
        return;
      }
    } catch (e) { }
    
    try {
      window.close();
      return;
    } catch (e) { }
    
    try {
      if (window.history.length > 1) {
        window.history.back();
        return;
      }
    } catch (e) { }
    
    // Final fallback for webview / browser
    window.location.replace('/logout');
  };

  const closeWebApp = () => {
    if ((window as any).Telegram?.WebApp) {
      (window as any).Telegram.WebApp.close();
    } else {
      window.location.href = '/';
    }
  };

  const goToPayment = () => {
    if (!orderId) return;
    const driverPhone = localStorage.getItem('driver_phone') || searchParams.get('phone') || '';
    const query = new URLSearchParams({ orderId });
    if (driverPhone) query.set('phone', driverPhone);
    navigate(`${DRIVER_ROUTES.payment}?${query.toString()}`, { replace: true });
  };

  if (status === 'checking') {
    return (
      <div className="driver-state-page" dir="rtl">
        <DriverStatePanel
          icon={Loader2}
          title="בודקים את פרטי הנהג"
          tone="loading"
          description={<p>רגע אחד, מאמתים את החשבון לפני המעבר למסך המתאים.</p>}
        />
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="driver-state-page" dir="rtl">
        <DriverStatePanel
          icon={CheckCircle}
          title={orderId ? 'הנסיעה שויכה בהצלחה' : 'ההרשמה נקלטה'}
          tone="success"
          className="max-w-md"
          description={
            <p>{orderId
              ? 'פרטי הנהג סונכרנו עם ההזמנה. אפשר להמשיך עכשיו למסך התשלום ולקבל את פרטי הנסיעה.'
              : 'הפרטים הועברו לאישור מנהל. נעדכן אותך לאחר בדיקת הבקשה.'}</p>
          }
        >
          {orderId ? (
            <button onClick={goToPayment} className="driver-state-primary-button">
              <ArrowRight size={22} /> המשך לתשלום עמלה
            </button>
          ) : (
            <button onClick={handleClose} className="driver-state-secondary-button">
              <ArrowRight size={22} /> סגור דף
            </button>
          )}
        </DriverStatePanel>
      </div>
    );
  }

  return (
    <div className="driver-registration-shell min-h-screen flex items-center justify-center p-4 sm:p-6 font-sans" dir="rtl">
      <div className="driver-registration-card bg-white rounded-[2rem] shadow-xl p-5 sm:p-8 w-full max-w-lg border border-slate-100">

        <header className="flex justify-between items-center mb-8">
          <button onClick={closeWebApp} className="p-3 hover:bg-slate-100 rounded-xl transition text-slate-400">
            <ArrowRight size={24} />
          </button>
          <div className="flex flex-col items-center">
            <div className="w-12 h-12 bg-yellow-400 rounded-xl flex items-center justify-center text-slate-900 font-black text-xl shadow-lg mb-1">TX</div>
            <span className="text-xs font-bold text-slate-400 tracking-widest">DRIVER</span>
          </div>
          <div className="w-12"></div>
        </header>

        <h1 className="driver-registration-title text-3xl sm:text-4xl font-black text-slate-900 mb-2 tracking-tight">הצטרף לצי המוניות</h1>
        <p className="driver-registration-subtitle text-slate-600 mb-4 font-medium text-lg leading-relaxed">סידור עבודה חכם - ללא דמי מנוי קבועים.</p>
        <div className="driver-registration-highlight inline-flex items-center gap-2 text-[10px] text-[#FACC15] font-black mb-10 bg-[#FACC15]/5 px-4 py-2 rounded-full border border-[#FACC15]/10 uppercase tracking-widest">
          <Zap size={14} className="fill-current" /> שלם רק על נסיעה שבוצעה • גמישות מלאה
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {orderId && (
            <div className="bg-blue-500/10 border border-blue-500/20 p-5 rounded-2xl text-sm text-blue-400 mb-6 flex items-start gap-3 backdrop-blur-md">
              <div className="mt-0.5"><AlertCircle size={18} /></div>
              <div className="font-medium leading-relaxed"><span className="font-black block text-xs uppercase tracking-widest mb-1">השלמת רישום מהירה</span>המערכת זיהתה הזמנה שמחכה לך (<strong>{orderId}</strong>). <br />הזן את פרטייך והנסיעה תשוריין לך באופן מיידי.</div>
            </div>
          )}

          {/* Driver Name */}
          <div className="space-y-2">
            <label htmlFor="driverName" className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mr-1">שם מלא באנגלית/עברית</label>
            <div className="relative">
              <User className="absolute right-4 top-4 text-slate-500" size={20} />
              <input
                id="driverName"
                {...register('driverName')}
                placeholder="ישראל ישראלי"
                aria-invalid={!!errors.driverName}
                className={`driver-registration-input w-full pr-12 pl-4 py-4 border ${errors.driverName ? 'border-red-500' : 'border-slate-200'} rounded-2xl outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 font-bold text-slate-900 text-lg transition-all placeholder:font-normal placeholder:text-slate-400`}
              />
            </div>
            {errors.driverName && <p role="alert" className="text-red-500 text-xs mt-2 font-bold">{errors.driverName.message}</p>}
          </div>

          {/* Phone Number */}
          <div className="space-y-2">
            <label htmlFor="phone" className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mr-1 flex items-center gap-2">
              מספר טלפון נייד
              {isPhoneSystemSource && (
                <span className="driver-registration-sync text-[9px] bg-[#FACC15]/10 text-[#FACC15] px-2 py-0.5 rounded-full flex items-center gap-1 border border-[#FACC15]/20">
                  <Zap size={10} className="fill-current" /> סונכרן
                </span>
              )}
            </label>
            <div className="relative">
              <Phone className="absolute right-4 top-4 text-slate-500 w-5 h-5" />
              <input
                id="phone"
                {...register('phone')}
                type="tel"
                placeholder="050-0000000"
                aria-invalid={!!errors.phone}
                className={`driver-registration-input w-full pr-12 pl-4 py-4 border ${errors.phone ? 'border-red-500' : 'border-slate-200'} rounded-2xl focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 outline-none bg-white text-slate-900 font-bold text-lg tracking-widest`}
                readOnly={isPhoneSystemSource}
                dir="ltr"
              />
            </div>
            {errors.phone && <p role="alert" className="text-red-500 text-xs mt-2 font-bold">{errors.phone.message}</p>}
          </div>

          {/* Service Area */}
          <div className="space-y-2">
            <label htmlFor="serviceArea" className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mr-1">אזור שירות עיקרי</label>
            <div className="relative">
              <MapPin className="absolute right-4 top-4 text-slate-500 w-5 h-5 pointer-events-none" />
              <ChevronDown className="absolute left-4 top-4 text-slate-500 w-5 h-5 pointer-events-none" />
              <select
                id="serviceArea"
                {...register('serviceArea')}
                aria-invalid={!!errors.serviceArea}
                className={`driver-registration-input w-full pr-12 pl-4 py-4 border ${errors.serviceArea ? 'border-red-500' : 'border-slate-200'} rounded-2xl focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 outline-none bg-white text-slate-900 font-bold text-lg appearance-none transition-all`}
              >
                <option value="" disabled>בחר אזור...</option>
                {ISRAEL_DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            {errors.serviceArea && <p role="alert" className="text-red-500 text-xs mt-2 font-bold">{errors.serviceArea.message}</p>}
          </div>

          {/* License & Plate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label htmlFor="licenseNumber" className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mr-1">מס׳ רישיון</label>
              <input
                id="licenseNumber"
                {...register('licenseNumber')}
                type="text"
                aria-invalid={!!errors.licenseNumber}
                className={`driver-registration-input w-full p-4 border ${errors.licenseNumber ? 'border-red-500' : 'border-slate-200'} rounded-2xl focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 outline-none bg-white text-slate-900 font-bold text-lg transition-all`}
                placeholder="1234567"
              />
              {errors.licenseNumber && <p role="alert" className="text-red-500 text-xs mt-2 font-bold">{errors.licenseNumber.message}</p>}
            </div>
            <div className="space-y-2">
              <label htmlFor="taxiPlateNumber" className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mr-1">לוחית זיהוי/כובע</label>
              <input
                id="taxiPlateNumber"
                {...register('taxiPlateNumber')}
                type="text"
                aria-invalid={!!errors.taxiPlateNumber}
                className={`driver-registration-input w-full p-4 border ${errors.taxiPlateNumber ? 'border-red-500' : 'border-slate-200'} rounded-2xl focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 outline-none bg-white text-slate-900 font-bold text-lg transition-all`}
                placeholder="00-000-00"
              />
              {errors.taxiPlateNumber && <p role="alert" className="text-red-500 text-xs mt-2 font-bold">{errors.taxiPlateNumber.message}</p>}
            </div>
          </div>

          {/* Telegram ID */}
          <div className="space-y-2">
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mr-1 flex items-center gap-2">
              Telegram ID
              {isTelegramSystemSource && (
                <span className="text-[9px] bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded-full flex items-center gap-1 border border-blue-500/20">
                  <Send size={10} /> מאומת
                </span>
              )}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Send className="absolute right-4 top-4 text-slate-500 w-5 h-5" />
                <input
                  {...register('telegramId')}
                  type="text"
                  className="driver-registration-input w-full pr-12 pl-4 py-4 bg-white border border-slate-200 rounded-2xl focus:ring-4 focus:ring-blue-500/15 outline-none text-slate-900 font-bold text-lg"
                  readOnly={isTelegramSystemSource}
                  placeholder="מספר מזהה"
                />
              </div>
            </div>
          </div>

          {/* Consent Checkbox - [FIX #12] Added keyboard accessibility with onKeyDown */}
          <Checkbox
            checked={watch('hasConsented') || false}
            onChange={(checked) => setValue('hasConsented', checked)}
            label={
              <span className="text-[11px] text-slate-400 leading-relaxed">
                <span className="text-slate-600 font-medium">
                  אני מאשר/ת את{' '}
                  <Link to="/privacy-policy" className="driver-registration-link text-[#FACC15] font-black hover:underline mx-1">תקנון הנהגים</Link>
                  {' '}וכן את{' '}
                  <Link to="/privacy-policy" className="driver-registration-link text-[#FACC15] font-black hover:underline mx-1">מדיניות הפרטיות</Link>
                </span>
                . אני מסכים לקבל עדכונים תפעוליים והצעות לנסיעות באפליקציה ובטלגרם.
              </span>
            }
            color="amber"
            size="md"
          />
          {errors.hasConsented && <p className="text-red-500 text-xs font-bold leading-none">{errors.hasConsented.message}</p>}

          {serverError && (
            <div className="bg-red-50 text-red-600 p-4 rounded-lg text-sm flex items-center gap-2 border border-red-100">
              <AlertCircle size={20} />
              {serverError}
            </div>
          )}

          <button type="submit" disabled={isSubmitting} className="driver-registration-submit driver-state-primary-button mt-6 disabled:opacity-60">
            {isSubmitting ? <><Loader2 className="animate-spin" size={20} /> שולח בקשה מאובטחת...</> : orderId ? 'הרשם ושייך את הנסיעה' : 'שלח בקשת הצטרפות'}
          </button>
        </form>
      </div>
    </div>
  );
};
