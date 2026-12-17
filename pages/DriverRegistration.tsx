import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { confirmDriverForOffer, registerDriverAndAssignOrder, registerDriverSelf } from '../services/driverApi';
import { User, Phone, MapPin, CheckCircle, AlertCircle, Send, ChevronDown, Loader2, Zap, ArrowRight, Check } from 'lucide-react';
import { ISRAEL_DISTRICTS } from '../locations';
import { normalizePhone, isValidPhone } from '../utils/phone';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Checkbox } from '../components/ui/Checkbox';
import { DRIVER_ROUTES } from '../config/routes';
import { DriverStatePanel } from '../components/DriverStatePanel';
import { DriverTermsDialog } from '../components/accept-ride/DriverTermsDialog';
import { rememberDriverTerms } from '../components/accept-ride/driverFlow';
import { useVehicleLookup } from '../hooks/useVehicleLookup';
import { formatVehicleDate, normalizeVehiclePlate, TEST_EXPIRY_LABEL, vehicleStatusLabel } from '../utils/vehicle';
import { VehicleLookup } from '../types';
import {
  clearPendingWhatsAppLogin,
  loadPendingWhatsAppLogin,
  savePendingWhatsAppLogin,
  startWhatsAppLogin,
  verifyWhatsAppLoginOtp,
  WhatsAppLoginSession
} from '../services/whatsappLogin';

const DRIVER_REGISTRATION_RETURN_KEY = 'taxi_driver_registration_return';
const DRIVER_REGISTRATION_DRAFT_KEY = 'taxi_driver_registration_draft';

const clearDriverRegistrationReturn = () => {
  try {
    sessionStorage.removeItem(DRIVER_REGISTRATION_RETURN_KEY);
  } catch {
    // Storage can be unavailable in private browsing.
  }
};

const driverSchema = z.object({
  driverName: z.string().min(2, 'שם מלא חייב להכיל לפחות 2 תווים'),
  phone: z.string().min(9, 'מספר טלפון חייב להכיל לפחות 9 ספרות').refine((val) => isValidPhone(val), {
    message: 'מספר הטלפון אינו תקין. נא להזין מספר נייד ישראלי (05...) או מספר בינלאומי תקין.'
  }),
  serviceArea: z.string().min(1, 'חובה לבחור אזור שירות'),
  licenseNumber: z.string().min(5, 'מספר רישיון לא תקין'),
  taxiPlateNumber: z.string().regex(/^\d{7,8}$/, 'יש להזין לוחית רישוי בת 7–8 ספרות'),
  telegramId: z.string().optional(),
  telegramUsername: z.string().optional(),
  orderId: z.string().optional(),
  hasConsented: z.boolean().refine(val => val === true, {
    message: 'חובה לאשר את תנאי השימוש ומדיניות הפרטיות'
  })
});

type DriverForm = z.infer<typeof driverSchema>;

const saveDriverRegistrationDraft = (draft: DriverForm, vehicle?: VehicleLookup) => {
  try {
    sessionStorage.setItem(DRIVER_REGISTRATION_DRAFT_KEY, JSON.stringify({ form: draft, vehicle }));
  } catch {
    // The form remains usable when session storage is unavailable.
  }
};

const loadDriverRegistrationDraft = (): { form: DriverForm; vehicle?: VehicleLookup } | null => {
  try {
    const raw = sessionStorage.getItem(DRIVER_REGISTRATION_DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const saved = parsed && typeof parsed === 'object' && 'form' in parsed
      ? parsed as { form: unknown; vehicle?: VehicleLookup }
      : { form: parsed };
    const result = driverSchema.safeParse(saved.form);
    return result.success ? { form: result.data, vehicle: saved.vehicle } : null;
  } catch {
    return null;
  }
};

const clearDriverRegistrationDraft = () => {
  try {
    sessionStorage.removeItem(DRIVER_REGISTRATION_DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
};

export const DriverRegistration: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState<'idle' | 'success' | 'checking' | 'verifying' | 'submitting'>('idle');
  const [serverError, setServerError] = useState('');
  const [plateError, setPlateError] = useState('');
  const [authSession, setAuthSession] = useState<WhatsAppLoginSession | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [verifiedSessionId, setVerifiedSessionId] = useState('');
  const [registrationOutcome, setRegistrationOutcome] = useState<{
    approvalPending: boolean;
    rideAssigned: boolean;
    paymentBypassed: boolean;
    autoApproved: boolean;
  } | null>(null);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const registrationPayload = useRef<DriverForm | null>(null);

  // Flags to track if data truly came from the system (URL)
  const [isPhoneSystemSource, setIsPhoneSystemSource] = useState(false);
  const [isTelegramSystemSource, setIsTelegramSystemSource] = useState(false);

  const { register, handleSubmit, setValue, watch, getValues, formState: { errors, isSubmitting } } = useForm<DriverForm>({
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
  const watchedPlate = watch('taxiPlateNumber');
  const vehicleLookup = useVehicleLookup(watchedPlate || '');
  const orderId = searchParams.get('orderId');

  useEffect(() => {
    const pending = loadPendingWhatsAppLogin('driver');
    if (!pending || pending.purpose !== 'registration') return;
    const urlPhone = searchParams.get('phone');
    if (urlPhone && normalizePhone(urlPhone) !== pending.phone) {
      clearPendingWhatsAppLogin('driver');
      clearDriverRegistrationReturn();
      return;
    }
    const draft = loadDriverRegistrationDraft();
    if (draft && normalizePhone(draft.form.phone) === pending.phone) {
      (Object.keys(draft.form) as Array<keyof DriverForm>).forEach((key) => {
        setValue(key, draft.form[key], { shouldValidate: false });
      });
      registrationPayload.current = draft.form;
      vehicleLookup.restore(draft.vehicle);
    } else {
      setValue('phone', pending.phone, { shouldValidate: false });
    }
    setAuthSession(pending.session);
    setStatus('verifying');
  }, [searchParams, setValue, vehicleLookup.restore]);

  useEffect(() => {
    if (vehicleLookup.state.vehicle) {
      saveDriverRegistrationDraft(getValues(), vehicleLookup.state.vehicle);
    }
  }, [vehicleLookup.state, getValues]);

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
    if (!orderId) return;
    const journeyToken = localStorage.getItem('taxi_ride_journey_token') || '';
    if (journeyToken && localStorage.getItem('taxi_ride_journey_order') === orderId) return;

    const savedPhone = localStorage.getItem('driver_phone');
    // If we have a saved phone, and we didn't arrive here with a specific phone in URL to override it
    if (!savedPhone || searchParams.get('phone')) return;

    setStatus('checking');
    const timer = window.setTimeout(() => {
      navigate(`/accept-ride?orderId=${encodeURIComponent(orderId)}`);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [orderId, navigate, searchParams]);

  const submitDriverRegistration = async (data: DriverForm, sessionId: string) => {
    setStatus('submitting');
    setServerError('');
    const normalized = normalizePhone(data.phone);
    try {
      // Ensure normalized phone is sent
      const payload: Record<string, unknown> = {
        ...data,
        phone: normalized,
        taxiPlateNumber: normalizeVehiclePlate(data.taxiPlateNumber),
        inviteToken: searchParams.get('inviteToken') || '',
        whatsappSessionId: sessionId,
        idempotencyKey: `driver-registration:${sessionId}`
      };
      let journeyToken = localStorage.getItem('taxi_ride_journey_token') || '';
      const refreshJourneyToken = async () => {
        if (!data.orderId) throw new Error('חסרים פרטי ההזמנה לצורך חידוש האימות.');
        const confirmation = await confirmDriverForOffer({
          orderId: data.orderId,
          phone: normalized,
          inviteToken: payload.inviteToken
        });
        if (!confirmation.ok || !confirmation.data?.journeyToken) {
          throw new Error(confirmation.error || 'קישור ההזמנה אינו תקף עוד. בקשו קישור הזמנה חדש.');
        }
        journeyToken = confirmation.data.journeyToken;
        localStorage.setItem('taxi_ride_journey_token', journeyToken);
        localStorage.setItem('taxi_ride_journey_order', data.orderId);
      };

      if (data.orderId && (
        !journeyToken ||
        localStorage.getItem('taxi_ride_journey_order') !== data.orderId
      )) {
        await refreshJourneyToken();
      }

      let res = data.orderId
        ? await registerDriverAndAssignOrder(payload, journeyToken)
        : await registerDriverSelf(payload);
      if (data.orderId && !res.ok && /ride session (?:required|mismatch)/i.test(String(res.error || ''))) {
        await refreshJourneyToken();
        res = await registerDriverAndAssignOrder(payload, journeyToken);
      }

      if (res.ok && res.data) {
        // Save normalized phone to ensure consistency
        localStorage.setItem('driver_phone', normalized);
        // The terms were accepted in this form; do not ask again on each ride.
        rememberDriverTerms(normalized);
        const resData = res.data;
        const responseStatus = String(resData.status || '').trim().toLowerCase();
        const registrationToken = resData.token || '';
        const approvalPending = resData.registrationPending === true ||
          ['pending_approval', 'pending', 'unverified'].includes(responseStatus);
        if (approvalPending && registrationToken) {
          throw new Error('תשובת ההרשמה אינה תקינה. נהג ממתין לא יכול לקבל אסימון כניסה.');
        }
        if (!approvalPending && (!registrationToken || responseStatus !== 'active')) {
          throw new Error('תשובת ההרשמה אינה תקינה. יש לנסות שוב או לפנות למנהל התחנה.');
        }
        if (approvalPending) {
          localStorage.removeItem('taxi_driver_token');
          localStorage.removeItem('taxi_driver_id');
        } else {
          localStorage.setItem('taxi_driver_token', registrationToken);
          const driverId = resData.driver_id || resData.driverId;
          if (driverId) localStorage.setItem('taxi_driver_id', driverId);
          localStorage.removeItem('taxi_ride_journey_token');
          localStorage.removeItem('taxi_ride_journey_order');
        }

        setRegistrationOutcome({
          approvalPending,
          rideAssigned: !approvalPending && resData.rideAssigned === true,
          paymentBypassed: resData.paymentBypassed === true,
          autoApproved: resData.autoApproved === true
        });
        clearPendingWhatsAppLogin('driver');
        clearDriverRegistrationReturn();
        clearDriverRegistrationDraft();
        setAuthSession(null);
        setVerifiedSessionId('');
        registrationPayload.current = null;
        setStatus('success');
      } else {
        const errorCode = res.error_code || res.errorCode;
        const verificationExpired = /whatsapp phone verification.*(?:not complete|expired)|could not verify driver phone number/i
          .test(String(res.error || ''));
        if (errorCode === 'VEHICLE_NOT_FOUND') {
          setPlateError('הרכב אינו רשום כמונית פעילה במאגר משרד התחבורה.');
        } else if (errorCode === 'VEHICLE_TEST_EXPIRED') {
          setPlateError('תוקף הטסט פג. הבקשה תועבר לאישור התחנה.');
        } else {
          setServerError(res.error || 'שגיאה בהרשמה');
        }
        if (verificationExpired) {
          clearPendingWhatsAppLogin('driver');
          clearDriverRegistrationReturn();
          setAuthSession(null);
          setVerifiedSessionId('');
          setOtpCode('');
          setServerError('פג תוקף אימות WhatsApp. בקשו קוד חדש והשלימו את ההרשמה שוב.');
        }
        setStatus('idle');
      }
    } catch (err) {
      setStatus('idle');
      setServerError(err instanceof Error ? err.message : 'שגיאת תקשורת');
    }
  };
  const onSubmit = async (data: DriverForm) => {
    setServerError('');
    const normalizedData = { ...data, phone: normalizePhone(data.phone) };
    registrationPayload.current = normalizedData;
    saveDriverRegistrationDraft({
      ...normalizedData,
      taxiPlateNumber: normalizeVehiclePlate(normalizedData.taxiPlateNumber)
    }, vehicleLookup.state.vehicle);

    if (verifiedSessionId) {
      await submitDriverRegistration(normalizedData, verifiedSessionId);
      return;
    }
    if (authSession) {
      await verifyRegistrationOtp();
      return;
    }

    setStatus('verifying');
    try {
      try {
        sessionStorage.setItem(DRIVER_REGISTRATION_RETURN_KEY, `${location.pathname}${location.search}${location.hash}`);
      } catch {
        // The current registration screen can continue without a stored return path.
      }
      const session = await startWhatsAppLogin(normalizedData.phone, 'driver');
      savePendingWhatsAppLogin('driver', {
        session,
        phone: normalizedData.phone,
        name: normalizedData.driverName,
        purpose: 'registration'
      });
      setAuthSession(session);
      setOtpCode('');
    } catch (error) {
      clearPendingWhatsAppLogin('driver');
      clearDriverRegistrationReturn();
      setStatus('idle');
      setServerError(error instanceof Error ? error.message : 'לא ניתן להכין קוד אימות לוואטסאפ');
    }
  };

  async function verifyRegistrationOtp() {
    if (!authSession || isVerifyingOtp) return;
    if (!/^\d{8}$/.test(otpCode)) {
      setServerError('יש להזין את קוד האימות בן 8 הספרות שנשלח ב-WhatsApp.');
      return;
    }

    setIsVerifyingOtp(true);
    setServerError('');
    try {
      await verifyWhatsAppLoginOtp(authSession.sessionId, otpCode);
      setVerifiedSessionId(authSession.sessionId);
      const data = registrationPayload.current;
      if (data) {
        await submitDriverRegistration(data, authSession.sessionId);
      } else {
        setStatus('idle');
      }
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'אימות הקוד נכשל. בדקו את הקוד ונסו שוב.');
    } finally {
      setIsVerifyingOtp(false);
    }
  }

  // Leaving the form: inside Telegram close the mini app, otherwise go to the
  // login screen. (window.close() is silently ignored by normal browser tabs,
  // which used to leave the "close" button doing nothing.)
  const leaveToLogin = () => {
    const telegramWebApp = (window as any).Telegram?.WebApp;
    if (telegramWebApp?.initData && telegramWebApp.close) {
      try {
        telegramWebApp.close();
        return;
      } catch (e) {
        // Fall through to in-app navigation.
      }
    }
    navigate(DRIVER_ROUTES.login, { replace: true });
  };

  const goToPayment = () => {
    if (!orderId) return;
    const driverPhone = localStorage.getItem('driver_phone') || searchParams.get('phone') || '';
    if (registrationOutcome?.paymentBypassed) {
      const query = new URLSearchParams();
      if (driverPhone) query.set('phone', driverPhone);
      const queryString = query.toString();
      navigate(`/ride/${encodeURIComponent(orderId)}${queryString ? `?${queryString}` : ''}`, { replace: true });
      return;
    }
    const query = new URLSearchParams({ orderId });
    if (driverPhone) query.set('phone', driverPhone);
    navigate(`${DRIVER_ROUTES.payment}?${query.toString()}`, { replace: true });
  };

  useEffect(() => {
    if (status !== 'success' || registrationOutcome?.approvalPending) return;
    const timer = window.setTimeout(() => {
      if (orderId && registrationOutcome?.rideAssigned) goToPayment();
      else navigate(DRIVER_ROUTES.portal, { replace: true });
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [status, registrationOutcome, orderId, navigate]);

  const cancelVerification = () => {
    clearPendingWhatsAppLogin('driver');
    clearDriverRegistrationReturn();
    registrationPayload.current = null;
    setAuthSession(null);
    setOtpCode('');
    setVerifiedSessionId('');
    setStatus('idle');
    setServerError('');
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

  if (status === 'submitting') {
    return (
      <div className="driver-state-page" dir="rtl">
        <DriverStatePanel
          icon={Loader2}
          title="משלימים את ההרשמה"
          tone="loading"
          description={<p>המספר אומת. שומרים את פרטי הנהג{orderId ? ' ומשייכים את הנסיעה' : ''}.</p>}
        />
      </div>
    );
  }

  if (status === 'success') {
    const approvalPending = registrationOutcome?.approvalPending === true;
    return (
      <div className="driver-state-page" dir="rtl">
        <DriverStatePanel
          icon={CheckCircle}
          title={approvalPending
            ? 'ההרשמה ממתינה לאישור מנהל התחנה'
            : registrationOutcome?.autoApproved
              ? 'ברוך הבא, הרכב אומת והחשבון הופעל'
              : orderId ? 'הנסיעה שויכה בהצלחה' : 'ההרשמה נקלטה'}
          tone={approvalPending ? 'warning' : 'success'}
          className="max-w-md"
          description={
            <p>{approvalPending
              ? orderId
                ? 'מספר הטלפון אומת, אך הנסיעה לא שויכה. לאחר אישור מנהל התחנה יהיה אפשר להתחבר ולקבל נסיעות.'
                : 'מספר הטלפון אומת. לאחר אישור מנהל התחנה יהיה אפשר להתחבר לאזור הנהג.'
              : orderId && registrationOutcome?.rideAssigned
                ? registrationOutcome.paymentBypassed
                  ? 'פרטי הנהג והנסיעה אושרו. אפשר להמשיך ישירות למסך פרטי הנסיעה.'
                  : 'פרטי הנהג סונכרנו עם ההזמנה. אפשר להמשיך עכשיו למסך התשלום ולקבל את פרטי הנסיעה.'
                : registrationOutcome?.autoApproved
                  ? 'הרכב אומת והחשבון הופעל. מעבירים אותך לפורטל הנהג.'
                  : 'מספר הטלפון אומת וההרשמה נקלטה. מעבירים אותך לפורטל הנהג.'}</p>
          }
        >
          {orderId && !approvalPending && registrationOutcome?.rideAssigned ? (
            <button type="button" onClick={goToPayment} className="tp-cta tp-cta--pay">
              {registrationOutcome.paymentBypassed ? 'לפרטי הנסיעה' : 'המשך לתשלום עמלה'}
            </button>
          ) : (
            <button type="button" onClick={() => navigate(DRIVER_ROUTES.portal, { replace: true })} className="tp-cta">
              מעבר לפורטל הנהג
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
          <button type="button" onClick={leaveToLogin} className="driver-registration-back" aria-label="חזרה למסך הכניסה">
            <ArrowRight size={24} aria-hidden="true" />
            <span>חזרה</span>
          </button>
          <div className="flex flex-col items-center">
            <div className="w-12 h-12 bg-yellow-400 rounded-xl flex items-center justify-center text-slate-900 font-black text-xl shadow-lg mb-1">TX</div>
            <span className="text-xs font-bold text-slate-400 tracking-widest">DRIVER</span>
          </div>
          <div className="w-12"></div>
        </header>

        <h1 className="driver-registration-title text-3xl sm:text-4xl font-black text-slate-900 mb-2 tracking-tight">הצטרף לצי המוניות</h1>
        <p className="driver-registration-subtitle text-slate-600 mb-4 font-medium text-lg leading-relaxed">סידור עבודה חכם - ללא דמי מנוי קבועים.</p>
        <div className="driver-registration-highlight inline-flex items-center gap-2 text-sm text-[#FACC15] font-black mb-10 bg-[#FACC15]/5 px-4 py-2 rounded-full border border-[#FACC15]/10">
          <Zap size={14} className="fill-current" /> שלם רק על נסיעה שבוצעה • גמישות מלאה
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {orderId && (
            <div className="bg-blue-500/10 border border-blue-500/20 p-5 rounded-2xl text-sm text-blue-400 mb-6 flex items-start gap-3 backdrop-blur-md">
              <div className="mt-0.5"><AlertCircle size={18} /></div>
              <div className="font-medium leading-relaxed"><span className="font-black block text-sm mb-1">השלמת רישום מהירה</span>המערכת זיהתה הזמנה שמחכה לך (<strong>{orderId}</strong>). <br />לאחר אימות המספר, ההרשמה תשויך לנסיעה אם לא נדרש אישור מנהל תחנה.</div>
            </div>
          )}

          {status === 'verifying' && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status" aria-live="polite">
              <p className="flex items-center gap-2 font-bold">
                {authSession
                  ? `הזינו את קוד 8 הספרות שנשלח ב-WhatsApp למספר המסתיים ב-${normalizePhone(watchedPhone).slice(-4)}.`
                  : 'מכינים קוד אימות לוואטסאפ…'}
              </p>
              {authSession && (
                <div className="mt-3 flex flex-col gap-3">
                  <label htmlFor="driver-registration-otp" className="driver-field-label">קוד אימות</label>
                  <input
                    id="driver-registration-otp"
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    pattern="[0-9]{8}"
                    value={otpCode}
                    onChange={(event) => {
                      setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 8));
                      if (serverError) setServerError('');
                    }}
                    aria-label="קוד אימות בן 8 ספרות"
                    className="driver-registration-input w-full p-4 border border-slate-200 rounded-2xl text-center tracking-[0.35em]"
                    placeholder="00000000"
                  />
                  <button type="button" onClick={() => { void verifyRegistrationOtp(); }} disabled={isVerifyingOtp} className="tp-cta">
                    {isVerifyingOtp ? <><Loader2 className="animate-spin" size={18} /> מאמתים…</> : 'אימות והמשך להרשמה'}
                  </button>
                </div>
              )}
              {authSession && (
                <button type="button" onClick={cancelVerification} className="tp-action-quiet mt-3">
                  ביטול אימות
                </button>
              )}
            </div>
          )}
          {verifiedSessionId && status === 'idle' && (
            <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-900" role="status">
              מספר הטלפון אומת. השלימו את הפרטים ושלחו את ההרשמה.
            </p>
          )}

          {/* Driver Name */}
          <div className="space-y-2">
            <label htmlFor="driverName" className="driver-field-label">שם מלא באנגלית/עברית</label>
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
            {errors.driverName && <p role="alert" className="tp-field-error">{errors.driverName.message}</p>}
          </div>

          {/* Phone Number */}
          <div className="space-y-2">
            <label htmlFor="phone" className="driver-field-label flex items-center gap-2">
              מספר טלפון נייד
              {isPhoneSystemSource && (
                <span className="driver-registration-sync text-xs bg-[#FACC15]/10 text-[#FACC15] px-2 py-0.5 rounded-full flex items-center gap-1 border border-[#FACC15]/20">
                  <Zap size={12} className="fill-current" /> הגיע מהקישור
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
                readOnly={isPhoneSystemSource || !!authSession || !!verifiedSessionId}
                dir="ltr"
              />
            </div>
            {errors.phone && <p role="alert" className="tp-field-error">{errors.phone.message}</p>}
          </div>

          {/* Service Area */}
          <div className="space-y-2">
            <label htmlFor="serviceArea" className="driver-field-label">אזור שירות עיקרי</label>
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
            {errors.serviceArea && <p role="alert" className="tp-field-error">{errors.serviceArea.message}</p>}
          </div>

          {/* License & Plate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label htmlFor="licenseNumber" className="driver-field-label">מס׳ רישיון</label>
              <input
                id="licenseNumber"
                {...register('licenseNumber')}
                type="text"
                aria-invalid={!!errors.licenseNumber}
                className={`driver-registration-input w-full p-4 border ${errors.licenseNumber ? 'border-red-500' : 'border-slate-200'} rounded-2xl focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 outline-none bg-white text-slate-900 font-bold text-lg transition-all`}
                placeholder="1234567"
              />
              {errors.licenseNumber && <p role="alert" className="tp-field-error">{errors.licenseNumber.message}</p>}
            </div>
            <div className="space-y-2">
              <label htmlFor="taxiPlateNumber" className="driver-field-label">לוחית זיהוי/כובע</label>
              <input
                id="taxiPlateNumber"
                {...register('taxiPlateNumber')}
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={watchedPlate || ''}
                onChange={(event) => {
                  setValue('taxiPlateNumber', normalizeVehiclePlate(event.target.value), { shouldValidate: true });
                  setPlateError('');
                }}
                onBlur={() => { void vehicleLookup.check(watchedPlate || ''); }}
                aria-invalid={!!errors.taxiPlateNumber}
                className={`driver-registration-input w-full p-4 border ${errors.taxiPlateNumber ? 'border-red-500' : 'border-slate-200'} rounded-2xl focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 outline-none bg-white text-slate-900 font-bold text-lg transition-all`}
                placeholder="12345678"
              />
              {errors.taxiPlateNumber && <p role="alert" className="tp-field-error">{errors.taxiPlateNumber.message}</p>}
              {plateError && <p role="alert" className="tp-field-error">{plateError}</p>}
              {vehicleLookup.state.status === 'loading' && (
                <p className="flex items-center gap-2 text-sm text-slate-600" role="status">
                  <Loader2 className="animate-spin" size={16} /> בודק מול מאגר משרד התחבורה…
                </p>
              )}
              {vehicleLookup.state.vehicle?.status === 'verified' && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <p className="flex items-center gap-2 font-black"><CheckCircle size={18} /> אומת כמונית פעילה</p>
                  <p className="mt-2">{vehicleLookup.state.vehicle.manufacturer || '—'} · {vehicleLookup.state.vehicle.model || '—'} · {vehicleLookup.state.vehicle.year || '—'}</p>
                  <p>מספר מקומות: {vehicleLookup.state.vehicle.seats ?? '—'}</p>
                  <p>{TEST_EXPIRY_LABEL}: {formatVehicleDate(vehicleLookup.state.vehicle.testExpiry)}</p>
                  <p className="mt-2 font-bold">הרכב אומת. החשבון יופעל אוטומטית עם השלמת ההרשמה</p>
                </div>
              )}
              {vehicleLookup.state.vehicle?.status === 'expired_test' && (
                <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-900" role="status">
                  {TEST_EXPIRY_LABEL} פג ב-{formatVehicleDate(vehicleLookup.state.vehicle.testExpiry)}. הבקשה תועבר לאישור התחנה
                </p>
              )}
              {vehicleLookup.state.vehicle?.status === 'cancelled' && (
                <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="status">
                  הרכב רשום כמבוטל במאגר. הבקשה תיבדק ידנית על ידי התחנה
                </p>
              )}
              {['not_taxi', 'not_found', 'invalid_plate'].includes(vehicleLookup.state.vehicle?.status || '') && (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
                  המספר אינו רשום כמונית במאגר משרד התחבורה. ניתן להמשיך, והבקשה תיבדק ידנית
                </p>
              )}
              {(vehicleLookup.state.status === 'unavailable' || vehicleLookup.state.status === 'rate_limited'
                || ['unavailable', 'unavailable_expiry'].includes(vehicleLookup.state.vehicle?.status || '')) && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700" role="status">
                  <p>לא ניתן לאמת כעת. ניתן להמשיך, והבקשה תיבדק ידנית</p>
                  <button type="button" onClick={() => { void vehicleLookup.check(watchedPlate || '', true); }} className="mt-2 font-bold text-blue-700 underline">
                    בדוק שוב
                  </button>
                </div>
              )}
              {vehicleLookup.state.vehicle && ![
                'verified', 'expired_test', 'cancelled', 'not_taxi', 'not_found',
                'invalid_plate', 'unavailable', 'unavailable_expiry', 'skipped'
              ].includes(vehicleLookup.state.vehicle.status) && (
                <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700" role="status">
                  {vehicleStatusLabel(vehicleLookup.state.vehicle.status)}. הבקשה תיבדק ידנית על ידי התחנה
                </p>
              )}
            </div>
          </div>

          {/* Telegram ID: optional. Shown open only when the link already supplied it. */}
          <details className="driver-registration-advanced" open={isTelegramSystemSource || undefined}>
            <summary>מתקדם: חיבור טלגרם (לא חובה)</summary>
            <div className="space-y-2 mt-3">
              <label htmlFor="telegramId" className="driver-field-label flex items-center gap-2">
                מזהה טלגרם
                {isTelegramSystemSource && (
                  <span className="text-xs bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded-full flex items-center gap-1 border border-blue-500/20">
                    <Send size={12} /> מאומת
                  </span>
                )}
              </label>
              <div className="relative">
                <Send className="absolute right-4 top-4 text-slate-500 w-5 h-5" />
                <input
                  id="telegramId"
                  {...register('telegramId')}
                  type="text"
                  className="driver-registration-input w-full pr-12 pl-4 py-4 bg-white border border-slate-200 rounded-2xl focus:ring-4 focus:ring-blue-500/15 outline-none text-slate-900 font-bold text-lg"
                  readOnly={isTelegramSystemSource}
                  placeholder="מספר מזהה"
                />
              </div>
            </div>
          </details>

          {/* Consent. The terms open in a dialog on this page, so the form is never lost. */}
          <div className="driver-consent-block">
            <Checkbox
              checked={watch('hasConsented') || false}
              onChange={(checked) => setValue('hasConsented', checked, { shouldValidate: true })}
              label={
                <span className="driver-consent-text">
                  אני מאשר/ת את תקנון הנהגים ואת מדיניות הפרטיות, ומסכים/ה לקבל עדכונים תפעוליים והצעות לנסיעות.
                </span>
              }
              color="amber"
              size="md"
            />
            <button type="button" onClick={() => setIsTermsOpen(true)} className="tp-action-quiet">
              קריאת התקנון ומדיניות הפרטיות
            </button>
          </div>
          {errors.hasConsented && <p role="alert" className="tp-field-error"><AlertCircle size={18} aria-hidden="true" />{errors.hasConsented.message}</p>}

          {serverError && (
            <p role="alert" className="tp-field-error"><AlertCircle size={18} aria-hidden="true" />{serverError}</p>
          )}

          <button type="submit" disabled={isSubmitting || status === 'verifying'} className="tp-cta tp-cta--go">
            {isSubmitting ? <><Loader2 className="animate-spin" size={22} aria-hidden="true" /> שולחים את הבקשה…</> : orderId ? 'הרשמה ושיוך הנסיעה' : 'שליחת בקשת הצטרפות'}
          </button>
        </form>
      </div>
      <DriverTermsDialog isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
    </div>
  );
};
