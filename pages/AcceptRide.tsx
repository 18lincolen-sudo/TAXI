
import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { acceptRideByPhone, requestOTP, sendToBackend, verifyOTP } from '../services/driverApi';
import { Phone, Loader2, CheckCircle, XCircle, AlertTriangle, ShieldCheck, User, Zap, Lock, DollarSign, MapPin } from 'lucide-react';
import { normalizePhone } from '../utils/phone';
import { hapticFeedback } from '../utils/haptics';

import { DriverMap } from '../components/DriverMap';
import { DriverIdentityForm } from '../components/accept-ride/DriverIdentityForm';
import { AcceptRideSuccess } from '../components/accept-ride/AcceptRideSuccess';
import { AcceptRideError } from '../components/accept-ride/AcceptRideError';
import { AcceptRideNotRegistered } from '../components/accept-ride/AcceptRideNotRegistered';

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
    const [otpSent, setOtpSent] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [otpError, setOtpError] = useState('');

    // State for Consent
    const [agreedToTerms, setAgreedToTerms] = useState(false);

    // Flow State
    const [status, setStatus] = useState<'identifying' | 'consent_required' | 'submitting' | 'success' | 'taken' | 'error' | 'not_registered'>('identifying');
    const [errorMessage, setErrorMessage] = useState('');
    const [takenDetails, setTakenDetails] = useState({ by: '' });
    const [confirmedPhone, setConfirmedPhone] = useState('');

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
            setOfferData(res.ok ? data : null);
            setOfferLoadState(res.ok && data ? 'loaded' : 'unavailable');
        } catch {
            // Avoid logging response payloads, which can contain ride or driver details.
            console.warn('[AcceptRide] Offer details could not be loaded');
            setOfferData(null);
            setOfferLoadState('unavailable');
        }
    };

    const toCoordinate = (value: unknown): number | undefined => {
        if (value === null || value === undefined || value === '') return undefined;
        const coordinate = typeof value === 'number' ? value : Number(value);
        return Number.isFinite(coordinate) ? coordinate : undefined;
    };

    useEffect(() => {
        if (!offerData && phoneNumber && phoneNumber.trim().length >= 9) {
            fetchOffer(phoneNumber);
        }
    }, [phoneNumber, offerData]);

    const identifyUser = () => {
        // 1. Check for Telegram WebApp
        const tg = (window as any).Telegram?.WebApp;
        if (tg && tg.initDataUnsafe?.user) {
            const user = tg.initDataUnsafe.user;
            setIdentityType('telegram');
            setTgUser(user);
            tg.expand(); // Open full screen in Telegram
            setStatus('consent_required');
            return;
        }

        // 2. Check for Phone in URL (WhatsApp Private Link) or LocalStorage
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

        let driverSessionToken = localStorage.getItem('taxi_driver_token') || '';
        if (!driverSessionToken) {
            if (identityType !== 'phone') {
                setIdentityType('phone');
                setPhoneNumber(phoneNumber || localStorage.getItem('driver_phone') || '');
                setOtpError('להמשך מאובטח יש לאמת את מספר הטלפון של הנהג.');
                return;
            }
            setOtpError('');
            setStatus('submitting');
            try {
                if (!otpSent) {
                    const otpResponse = await requestOTP(normalizePhone(phoneNumber));
                    if (!otpResponse.ok) {
                        const otpError = String(otpResponse.error || '');
                        const registrationRequired =
                            ['REGISTER_AS_DRIVER', 'DRIVER_NOT_FOUND', 'DRIVER_REGISTRATION_REQUIRED'].includes(otpError) ||
                            /נהג לא נמצא/.test(otpError);
                        if (registrationRequired) {
                            setStatus('not_registered');
                        } else {
                            setStatus('consent_required');
                            setOtpError(otpResponse.error || 'שליחת קוד האימות נכשלה.');
                        }
                        return;
                    }
                    setOtpSent(true);
                    setStatus('consent_required');
                    return;
                }

                const verification = await verifyOTP(normalizePhone(phoneNumber), otpCode);
                if (!verification.ok || !verification.data?.token) {
                    setStatus('consent_required');
                    setOtpError(verification.error || 'קוד האימות שגוי או שפג תוקפו.');
                    return;
                }
                localStorage.setItem('taxi_driver_token', verification.data.token);
                driverSessionToken = verification.data.token;
                if (verification.data.driverId || verification.data.driver_id) {
                    localStorage.setItem('taxi_driver_id', verification.data.driverId || verification.data.driver_id);
                }
                localStorage.setItem('driver_phone', normalizePhone(phoneNumber));
            } catch {
                setStatus('consent_required');
                setOtpError('לא ניתן לאמת כרגע. נסה שוב.');
                return;
            }
        }

        setStatus('submitting');

        try {
            let res;

            if (identityType === 'telegram') {
                console.log('[AcceptRide] Telegram flow:', { orderId, telegramId: tgUser?.id });
                res = await sendToBackend('acceptByTelegramWebApp', {
                    orderId,
                    telegramId: String(tgUser.id)
                });
            } else {
                // Phone Flow - use normalized phone
                const normalizedPhone = normalizePhone(phoneNumber);
                console.log('[AcceptRide] Phone flow:', { orderId, phoneSuffix: normalizedPhone.slice(-4) });
                res = await acceptRideByPhone({ orderId: orderId!, phone: normalizedPhone }, driverSessionToken);
                console.log('[AcceptRide] Response:', { ok: res.ok, errorCode: res.error_code });

                if (res.ok) {
                    // Only save on success
                    localStorage.setItem('driver_phone', normalizedPhone);
                }
            }

            handleResponse(res);

        } catch (e) {
            console.error('[AcceptRide] Error:', e);
            setStatus('error');
            setErrorMessage(`שגיאת תקשורת עם השרת: ${e instanceof Error ? e.message : String(e)}`);
        }
    };

    const handleResponse = (res: any) => {
        if (res.ok) {
            setStatus('success');
            if (res.driverPhone) setConfirmedPhone(res.driverPhone);
            // Universal haptic feedback
            hapticFeedback.success();
        } else if (res.error === 'NOT_REGISTERED' || res.error === 'DRIVER_NOT_ACTIVE') {
            setStatus('not_registered');
        } else if (res.error && res.error.startsWith('TAKEN')) {
            setStatus('taken');
            // Extract driver name if available "TAKEN: John Doe"
            const parts = res.error.split(':');
            const drvName = parts.length > 1 ? parts[1].trim() : 'נהג אחר';
            setTakenDetails({ by: drvName });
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

        query.set('skipAuthCheck', 'true');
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

    if (status === 'identifying' || status === 'submitting') {
        return (
            <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-4 text-slate-900" dir="rtl">
                <Loader2 className="animate-spin mb-4 text-primary" size={48} />
                <p className="font-bold text-lg text-slate-700 animate-pulse">
                    {status === 'identifying' ? 'מזהה משתמש...' : 'מאשר נסיעה מול המערכת...'}
                </p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-surface flex items-start sm:items-center justify-center p-2 sm:p-4 font-sans text-slate-900" dir="rtl">
            <div className="dashboard-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl w-full max-w-md shadow-2xl relative overflow-hidden border border-slate-100 mt-2 sm:mt-0">

                {/* Header / Brand */}
                <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-yellow-400 to-orange-500"></div>

                <div className="mb-4 sm:mb-6 text-center">
                    <span className="bg-slate-50 text-slate-700 px-3 py-1 rounded-full text-xs font-mono font-bold tracking-wider">
                        הזמנה #{orderId}
                    </span>
                </div>

                {/* Map Preview */}
                {offerData && (
                    <div className="mb-4 sm:mb-6 rounded-xl overflow-hidden shadow-sm sm:shadow-md border border-gray-200">
                        <DriverMap
                            apiKey={offerData.google_maps_api_key || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}
                            pickupLat={toCoordinate(offerData.pickupLat)}
                            pickupLng={toCoordinate(offerData.pickupLng)}
                            destLat={toCoordinate(offerData.destinationLat ?? offerData.destLat)}
                            destLng={toCoordinate(offerData.destinationLng ?? offerData.destLng)}
                            showUserLocation={false}
                            className="h-36 sm:h-40"
                        />
                        <div className="bg-gray-50 p-2 sm:p-3 text-[11px] sm:text-xs text-gray-500 flex flex-col sm:flex-row gap-1 sm:gap-0 justify-between sm:items-center">
                            <span className="flex items-center gap-1"><MapPin size={12} className="text-blue-500" /> {offerData.pickupAddress || offerData.pickup_address || 'כתובת האיסוף לא זמינה'}</span>
                            <span className="flex items-center gap-1"><MapPin size={12} className="text-red-500" /> {offerData.destinationAddress || offerData.destination_address || 'כתובת היעד לא זמינה'}</span>
                        </div>
                    </div>
                )}
                {offerLoadState === 'unavailable' && (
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
                        otpSent={otpSent}
                        otpCode={otpCode}
                        setOtpCode={setOtpCode}
                        otpError={otpError}
                        handleConfirmAndAccept={handleConfirmAndAccept}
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
                    />
                )}

                {/* --- NOT REGISTERED STATE --- */}
                {status === 'not_registered' && (
                    <AcceptRideNotRegistered goToRegistration={goToRegistration} />
                )}

                <div className="mt-6 sm:mt-8 pt-4 sm:pt-6 border-t border-gray-100 text-center">
                    <p className="text-[10px] text-gray-400 uppercase tracking-widest">Secured by TaxiPro Enterprise</p>
                </div>
            </div>
        </div >
    );
};
