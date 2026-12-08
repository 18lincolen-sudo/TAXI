
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { acceptRideByPhone, sendToBackend } from '../services/driverApi';
import { Phone, Loader2, CheckCircle, XCircle, AlertTriangle, ShieldCheck, User, Zap, Lock, DollarSign } from 'lucide-react';
import { normalizePhone } from '../utils/phone';
import { hapticFeedback } from '../utils/haptics';

import { DriverIdentityForm } from '../components/accept-ride/DriverIdentityForm';
import { AcceptRideSuccess } from '../components/accept-ride/AcceptRideSuccess';
import { AcceptRideError } from '../components/accept-ride/AcceptRideError';
import { AcceptRideNotRegistered } from '../components/accept-ride/AcceptRideNotRegistered';
import { DriverStatePanel } from '../components/DriverStatePanel';
import { DRIVER_ROUTES } from '../config/routes';
import { hasAcceptedDriverTerms } from '../components/accept-ride/driverFlow';

const isTakenResponse = (error: unknown, errorCode?: unknown) => {
    const message = String(error || '');
    return String(errorCode || '').toUpperCase() === 'TAKEN' ||
        /^TAKEN(?:\s|:|$)/i.test(message) ||
        /(?:תפוסה|נתפסה|נלקחה)\s+על\s+ידי/i.test(message);
};

const getTakenDriverName = (error: unknown, data: any) => {
    const responseName = data?.driverName || data?.driver_name || data?.takenBy || data?.taken_by;
    if (responseName) return String(responseName).trim();

    const message = String(error || '');
    const namedError = message.match(/(?:TAKEN\s*:\s*|(?:תפוסה|נתפסה|נלקחה)\s+על\s+ידי\s*)(.+)$/i);
    return namedError?.[1]?.trim().replace(/[.!?]+$/, '') || 'נהג אחר';
};

export const AcceptRide: React.FC = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const orderId = searchParams.get('orderId');

    // Offer Data for Map
    const [offerData, setOfferData] = useState<any>(null);
    const [offerLoadState, setOfferLoadState] = useState<'loading' | 'loaded' | 'unavailable'>('loading');

    // State for User Identity
    const [identityType, setIdentityType] = useState<'telegram' | 'phone' | null>(null);
    const [tgUser, setTgUser] = useState<any>(null);
    const [phoneNumber, setPhoneNumber] = useState('');
    const [authError, setAuthError] = useState('');

    // State for Consent
    const [agreedToTerms, setAgreedToTerms] = useState(false);

    // Flow State
    const [status, setStatus] = useState<'identifying' | 'consent_required' | 'submitting' | 'success' | 'taken' | 'error' | 'not_registered'>('identifying');
    const [errorMessage, setErrorMessage] = useState('');
    const [takenDetails, setTakenDetails] = useState({ by: '' });
    const [confirmedPhone, setConfirmedPhone] = useState('');
    const acceptanceRequestInProgress = useRef(false);

    useEffect(() => {
        if (!orderId) {
            setStatus('error');
            setErrorMessage('מספר הזמנה חסר בקישור.');
            return;
        }
        const initialPhone = searchParams.get('phone') || localStorage.getItem('driver_phone') || '';
        identifyUser();
        fetchOffer(initialPhone);
    }, [orderId]);

    const fetchOffer = async (overridePhone?: string) => {
        if (!orderId) return;
        setOfferLoadState('loading');
        try {
            const urlPhone = searchParams.get('phone');
            const storedPhone = localStorage.getItem('driver_phone');
            const rawPhone = overridePhone || urlPhone || storedPhone || '';
            const phone = rawPhone ? normalizePhone(rawPhone) : '';

            const res = await sendToBackend<any>('getOfferDetails', { orderId, phone, inviteToken: searchParams.get('inviteToken') || '' });
            const data = res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : null;
            const errorMessage = String(res.error || res.message || '');
            if (!res.ok && isTakenResponse(errorMessage, res.error_code)) {
                setTakenDetails({ by: getTakenDriverName(errorMessage, data) });
                setStatus('taken');
            }
            setOfferData(res.ok ? data : null);
            setOfferLoadState(res.ok && data ? 'loaded' : 'unavailable');
        } catch {
            // Avoid logging response payloads, which can contain ride or driver details.
            console.warn('[AcceptRide] Offer details could not be loaded');
            setOfferData(null);
            setOfferLoadState('unavailable');
        }
    };

    useEffect(() => {
        if (!offerData && phoneNumber && phoneNumber.trim().length >= 9) {
            fetchOffer(phoneNumber);
        }
    }, [phoneNumber, offerData]);

    const identifyUser = () => {
        const tg = (window as any).Telegram?.WebApp;
        if (tg) tg.expand();

        // A phone in the URL or browser storage is a convenience only; the driver confirms it on this screen.
        const urlPhone = searchParams.get('phone');
        const storedPhone = localStorage.getItem('driver_phone');
        const rawPhone = urlPhone || storedPhone;
        const detectedPhone = rawPhone ? normalizePhone(rawPhone) : '';

        if (detectedPhone) {
            setPhoneNumber(detectedPhone);
            setIdentityType('phone');
            setStatus('consent_required');
        } else {
            setIdentityType(null);
            setPhoneNumber('');
            setStatus('consent_required');
        }
    };

    const closeWebApp = () => {
        if ((window as any).Telegram?.WebApp) {
            (window as any).Telegram.WebApp.close();
        } else {
            navigate('/');
        }
    };

    const submitAcceptedRide = async (journeyToken: string) => {
        if (acceptanceRequestInProgress.current) return;
        acceptanceRequestInProgress.current = true;
        setStatus('submitting');
        try {
            const normalizedPhone = normalizePhone(phoneNumber);
            const res = await acceptRideByPhone({ orderId: orderId!, phone: normalizedPhone }, journeyToken);
            if (res.ok) localStorage.setItem('driver_phone', normalizedPhone);
            handleResponse(res);
        } catch (error) {
            console.error('[AcceptRide] Error:', error);
            setStatus('error');
            setErrorMessage(`שגיאת תקשורת עם השרת: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            // FE-13: Always reset the in-flight guard so a retry is possible
            // even if navigation after success somehow does not unmount this page.
            acceptanceRequestInProgress.current = false;
        }
    };

    const handleConfirmAndAccept = async () => {
        if (!agreedToTerms) {
            setErrorMessage('חובה לאשר את תנאי השימוש כדי להמשיך.');
            setStatus('error');
            return;
        }

        if (identityType === 'phone' && (!phoneNumber || phoneNumber.trim().length < 9)) {
            setErrorMessage('נא להזין מספר טלפון תקין (מינימום 9 ספרות).');
            setStatus('error');
            return;
        }

        setAuthError('');
        setStatus('submitting');
        try {
            const phone = normalizePhone(phoneNumber);
            const response = await sendToBackend<any>('confirmDriverForOffer', { orderId, phone, inviteToken: searchParams.get('inviteToken') || '' });
            const data = response.data || {};
            if (!response.ok || !data.journeyToken) { setStatus('error'); setErrorMessage(response.error || 'לא ניתן לאשר מספר כרגע'); return; }
            localStorage.setItem('taxi_ride_journey_token', data.journeyToken);
            localStorage.setItem('taxi_ride_journey_order', String(orderId));
            localStorage.setItem('driver_phone', phone);
            setPhoneNumber(phone);
            if (!data.registered || data.driverStatus !== 'active') { setIdentityType('phone'); setStatus('not_registered'); return; }
            await submitAcceptedRide(data.journeyToken);
        } catch (error) { setStatus('error'); setErrorMessage(error instanceof Error ? error.message : 'שגיאת תקשורת'); }
    };
    const handleResponse = (res: any) => {
        if (res.ok) {
            const paymentBypassed = res.paymentBypassed === true || res.data?.paymentBypassed === true;
            if (paymentBypassed) {
                localStorage.removeItem('taxi_ride_journey_token');
                localStorage.removeItem('taxi_ride_journey_order');
                const phone = normalizePhone(phoneNumber);
                const query = new URLSearchParams();
                if (phone) query.set('phone', phone);
                const queryString = query.toString();
                navigate(`/ride/${encodeURIComponent(orderId || '')}${queryString ? `?${queryString}` : ''}`, { replace: true });
                return;
            }
            setStatus('success');
            localStorage.removeItem('taxi_ride_journey_token');
            localStorage.removeItem('taxi_ride_journey_order');
            if (res.driverPhone) setConfirmedPhone(res.driverPhone);
            // Universal haptic feedback
            hapticFeedback.success();
        } else if (res.error === 'NOT_REGISTERED' || res.error === 'DRIVER_NOT_ACTIVE') {
            setStatus('not_registered');
        } else if (isTakenResponse(res.error, res.error_code)) {
            setStatus('taken');
            setTakenDetails({ by: getTakenDriverName(res.error, res.data) });
        } else {
            setStatus('error');
            // Map specific errors to Hebrew messages
            let userFriendlyError = res.error || 'שגיאה לא ידועה';
            
            const errorMap: Record<string, string> = {
                'Invalid Order ID': 'מספר הזמנה לא תקין',
                'Invalid Phone Number': 'מספר טלפון לא תקין',
                'מספר טלפון לא תקין': 'מספר טלפון לא תקין - חייב להכיל לפחות 9 ספרות',
                'ORDER_NOT_FOUND': 'ההזמנה לא נמצאה במערכת',
                'System Busy': 'המערכת עמוסה כרגע, אנא נסה שוב בעוד מספר שניות',
                'שגיאת תקשורת': 'בעיה בתקשורת עם השרת'
            };
            
            // Try exact match first
            if (errorMap[res.error]) {
                userFriendlyError = errorMap[res.error];
            } else {
                // Try partial match
                for (const [key, value] of Object.entries(errorMap)) {
                    if (res.error && res.error.includes(key)) {
                        userFriendlyError = value;
                        break;
                    }
                }
            }
            
            setErrorMessage(userFriendlyError);
        }
    };

    const goToRegistration = () => {
        const query = new URLSearchParams();
        query.set('orderId', orderId || '');
        const inviteToken = searchParams.get('inviteToken');
        if (inviteToken) query.set('inviteToken', inviteToken);

        if (identityType === 'telegram' && tgUser) {
            query.set('telegramId', String(tgUser.id));
            query.set('name', `${tgUser.first_name || ''} ${tgUser.last_name || ''}`);
            if (tgUser.username) query.set('username', tgUser.username);
        } else {
            if (phoneNumber) query.set('phone', phoneNumber);
        }

        navigate(`/register-driver?${query.toString()}`);
    };

    const handleClose = () => {
        if ((window as any).Telegram?.WebApp) {
            (window as any).Telegram.WebApp.close();
        } else {
            window.close();
            // Fallback - Safe UI Update
            window.location.href = '/';
        }
    };


    // --- RENDER ---

    if (status === 'identifying') {
        return (
            <div className="driver-state-page" dir="rtl">
                <DriverStatePanel
                    icon={ShieldCheck}
                    title="מכינים את הצעת הנסיעה"
                    tone="loading"
                    description={<p>מזהים את הנהג וטוענים את פרטי ההזמנה באופן מאובטח.</p>}
                >
                    <p className="driver-state-progress"><Loader2 size={18} /> מאמתים את פרטי הנהג…</p>
                </DriverStatePanel>
            </div>
        );
    }

    if (status === 'submitting') {
        return (
            <div className="driver-state-page" dir="rtl">
                <DriverStatePanel
                    icon={Loader2}
                    title="מאשרים את הנסיעה"
                    tone="loading"
                    description={<p>השיוך נרשם מול התחנה. נשמור אותך במסך הזה עד שנקבל תשובה סופית.</p>}
                >
                    <p className="driver-state-progress"><Loader2 size={18} /> מסנכרנים את ההזמנה…</p>
                </DriverStatePanel>
            </div>
        );
    }

    if (status === 'consent_required') {
        if (offerLoadState === 'loading') {
            return (
                <div className="driver-state-page" dir="rtl">
                    <DriverStatePanel
                        icon={ShieldCheck}
                        title="טוענים את פרטי הנסיעה"
                        tone="loading"
                        description={<p>עוד רגע, אנחנו מביאים את המסלול וההנחיות לפני האישור.</p>}
                    >
                        <p className="driver-state-progress"><Loader2 size={18} /> טוענים נתונים…</p>
                    </DriverStatePanel>
                </div>
            );
        }
    }

    return (
        <div className="driver-accept-shell min-h-screen bg-surface flex items-start sm:items-center justify-center p-2 sm:p-4 font-sans text-slate-900" dir="rtl">
            <div className="driver-accept-card dashboard-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl w-full max-w-md shadow-2xl relative overflow-hidden border border-slate-100 mt-2 sm:mt-0">

                {/* Header / Brand */}
                <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-yellow-400 to-orange-500"></div>

                <div className="mb-4 sm:mb-6 text-center">
                    <span className="bg-slate-50 text-slate-700 px-3 py-1 rounded-full text-xs font-mono font-bold tracking-wider">
                        הזמנה #{orderId}
                    </span>
                </div>

                {offerLoadState === 'unavailable' && status !== 'taken' && (
                    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
                        <p>פרטי המסלול אינם זמינים כרגע. אפשר להמשיך באישור הנסיעה.</p>
                        <button
                            type="button"
                            onClick={() => fetchOffer(phoneNumber)}
                            className="mt-2 font-bold underline underline-offset-2"
                        >
                            נסה לטעון שוב
                        </button>
                    </div>
                )}

                {/* --- CONSENT & CONFIRMATION SCREEN --- */}
                {status === 'consent_required' && (
                    <DriverIdentityForm
                        identityType={identityType}
                        tgUser={tgUser}
                        phoneNumber={phoneNumber}
                        setPhoneNumber={setPhoneNumber}
                        setIdentityType={setIdentityType}
                        agreedToTerms={agreedToTerms}
                        setAgreedToTerms={setAgreedToTerms}
                        termsRemembered={hasAcceptedDriverTerms(phoneNumber)}
                        authError={authError}
                        handleConfirmAndAccept={handleConfirmAndAccept}
                        offerData={offerData}
                    />
                )}

                {/* --- SUCCESS STATE --- */}
                {status === 'success' && (
                    <AcceptRideSuccess
                        orderId={orderId}
                        confirmedPhone={confirmedPhone}
                        tgUser={tgUser}
                        phoneNumber={phoneNumber}
                        handleClose={handleClose}
                    />
                )}

                {/* --- ERROR / TAKEN STATE --- */}
                {(status === 'error' || status === 'taken') && (
                    <AcceptRideError
                        status={status}
                        errorMessage={errorMessage}
                        takenDetails={takenDetails}
                        handleClose={handleClose}
                        onPortal={() => navigate(DRIVER_ROUTES.portal)}
                    />
                )}

                {/* --- NOT REGISTERED STATE --- */}
                {status === 'not_registered' && (
                    <AcceptRideNotRegistered goToRegistration={goToRegistration} />
                )}

                <div className="mt-6 sm:mt-8 pt-4 sm:pt-6 border-t border-gray-100 text-center">
                    <p className="driver-accept-footer text-[10px] text-gray-400 uppercase tracking-widest">Secured by TaxiPro Enterprise</p>
                </div>
            </div>
        </div >
    );
};
