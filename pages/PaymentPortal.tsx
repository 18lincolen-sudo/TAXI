
import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { sendToBackend, markPaymentCompleted, toCamelCase } from '../services/adminApi';
import { db } from '../firebase-config';
import { ref, onValue } from 'firebase/database';
import { Toast } from '../components/Toast';
import {
    CheckCircle,
    Loader2,
    XCircle,
    Smartphone,
    CreditCard,
    ExternalLink,
    Info,
    Copy,
    ArrowLeft,
    ChevronRight,
    ShieldCheck,
    DollarSign,
    Clock
} from 'lucide-react';

const AlertTriangle: React.FC<{ size?: number, className?: string }> = ({ size = 20, className = "" }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
);

export const PaymentPortal: React.FC = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();

    // Params from URL
    const orderId = searchParams.get('orderId');
    const phone = searchParams.get('phone');

    // Robust phone helper
    const getActivePhone = () => {
        if (phone && phone !== 'null' && phone !== 'undefined') return phone;
        const stored = localStorage.getItem('driver_phone');
        if (stored && stored !== 'null' && stored !== 'undefined') return stored;
        return '';
    };
    const activePhone = getActivePhone();

    // Eagerly save phone to localStorage
    useEffect(() => {
        if (phone && phone !== 'null' && phone !== 'undefined') {
            localStorage.setItem('driver_phone', phone);
        }
    }, [phone]);

    interface PaymentInfoResponse {
        commission: number;
        paymentCompleted: boolean | string;
        paypalEmail?: string;
        paymentPhone?: string;
        createdAt?: string;
        serverTime?: number;
    }

    const [status, setStatus] = useState<'loading' | 'active' | 'waiting_approval' | 'success' | 'error' | 'expired'>('loading');
    const [errorMessage, setErrorMessage] = useState('');
    const [paymentData, setPaymentData] = useState<PaymentInfoResponse | null>(null);
    const [isFlipped, setIsFlipped] = useState(false);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const [timeLeft, setTimeLeft] = useState<number | null>(null);
    const [targetEndTimestamp, setTargetEndTimestamp] = useState<number | null>(null);

    // Timer Interval (Drift-Proof)
    useEffect(() => {
        if (!targetEndTimestamp || status !== 'active') return;

        const updateTimer = () => {
            const now = Date.now();
            const remaining = Math.max(0, Math.floor((targetEndTimestamp - now) / 1000));
            setTimeLeft(remaining);
        };

        const timer = setInterval(updateTimer, 1000);
        updateTimer(); // Initial call

        return () => clearInterval(timer);
    }, [targetEndTimestamp, status]);

    // Handle Expiration
    useEffect(() => {
        if (timeLeft === 0 && status === 'active') {
            setStatus('expired');
        }
    }, [timeLeft, status]);

    useEffect(() => {
        // Check if returning from PayPal with success status
        const urlStatus = searchParams.get('status');
        if (urlStatus === 'success') {
            // Mark payment as completed in backend
            const markPayment = async () => {
                try {
                    const res = await markPaymentCompleted({ orderId: orderId!, phone: activePhone });
                    if (res.ok) {
                        setStatus('success');
                    } else {
                        setStatus('error');
                        setErrorMessage(res.error || 'שגיאה בסימון התשלום');
                    }
                } catch (e) {
                    setStatus('error');
                    setErrorMessage('שגיאת תקשורת בסימון התשלום');
                }
            };
            markPayment();
            return;
        }

        if (!orderId || !phone) {
            setStatus('error');
            setErrorMessage('פרטי נסיעה או תשלום חסרים.');
            return;
        }

        const fetchPaymentInfo = async () => {
            try {
                // Fetch order details from Sheets (Source of Truth)
                const res = await sendToBackend<PaymentInfoResponse>('getPaymentInfo', { orderId, phone });

                if (res.ok && res.data) {
                    setPaymentData(res.data);

                    // Check if already paid (Admin approved)
                    if (res.data.paymentCompleted === true || String(res.data.paymentCompleted).toLowerCase() === 'true') {
                        setStatus('success');
                        return; // Stop loading active state
                    }

                    // Only set active state if we are not already waiting/success
                    if (status === 'loading') {
                        if (res.data.createdAt && res.data.serverTime) {
                            // Calculate Absolute Target Time to prevent drift
                            const createdTime = new Date(res.data.createdAt).getTime();
                            const serverTime = res.data.serverTime;
                            const elapsed = serverTime - createdTime;
                            const duration = 10 * 60 * 1000; // Standardized to 10 Minutes

                            const remainingMs = Math.max(0, duration - elapsed);
                            const targetEndTime = Date.now() + remainingMs;
                            setTargetEndTimestamp(targetEndTime);

                            if (remainingMs > 0) {
                                setTimeLeft(Math.floor(remainingMs / 1000));
                                setStatus('active');
                            } else {
                                setStatus('expired');
                            }
                        } else {
                            // Fallback if no timestamps
                            console.warn('Missing timestamps for timer, using default 5m');
                            setTargetEndTimestamp(Date.now() + 300 * 1000);
                            setTimeLeft(300);
                            setStatus('active');
                        }
                    }
                } else {
                    if (status === 'loading') {
                        setStatus('error');
                        setErrorMessage(res.error || 'לא ניתן לאחזר פרטי תשלום.');
                    }
                }
            } catch (e) {
                if (status === 'loading') {
                    setStatus('error');
                    setErrorMessage('שגיאת תקשורת בטעינת הפרטים.');
                }
            }
        };

        fetchPaymentInfo();

        // [POLLING FALLBACK] - Exponential Backoff
        // Starts at 5s, caps at 60s, stops at 10m
        let pollDelay = 5000;
        const maxDelay = 60000;
        const maxDuration = 10 * 60 * 1000; // 10 minutes
        const startTime = Date.now();
        let timeoutId: NodeJS.Timeout;

        const schedulePoll = () => {
            if (Date.now() - startTime > maxDuration) return; // Stop after 10m

            timeoutId = setTimeout(() => {
                if (status === 'waiting_approval' || status === 'active') {
                    fetchPaymentInfo().finally(() => {
                        // Increase delay by 1.5x
                        pollDelay = Math.min(pollDelay * 1.5, maxDelay);
                        schedulePoll();
                    });
                }
            }, pollDelay);
        };

        schedulePoll();

        // FIREBASE LISTENER: Replaces polling for instant updates and avoids "Order not found" race conditions
        // [FIX] Sanitize ID – remove TAXI- prefix if present to match backend keys
        const cleanId = String(orderId).toUpperCase().replace(/^TAXI-/, '');
        const orderRef = ref(db, `active_orders/${cleanId}`);
        const unsubscribe = onValue(orderRef, (snapshot) => {
            const rawData = snapshot.val();
            if (rawData) {
                const data = toCamelCase(rawData);
                // Check payment status from Firebase
                // It might be stored as boolean OR string 'TRUE'/'FALSE'/'WAITING_APPROVAL'
                const rawStatus = String(data.paymentCompleted || data.paymentStatus || '').toLowerCase();
                const isPaid = (data.paymentCompleted === true || rawStatus === 'true' || rawStatus === 'yes');

                if (isPaid) {
                    setStatus('success');
                } else if (rawStatus === 'waiting_approval') {
                    // Update state to waiting (yellow clock) without full reload
                    setStatus((prev) => (prev !== 'success' ? 'waiting_approval' : prev));
                }
            }
        });

        // Auto-redirect to complete-ride page after 2 seconds on success
        useEffect(() => {
            if (status === 'success' && orderId) {
                const timer = setTimeout(() => {
                    navigate(`/ride/${orderId}?phone=${activePhone}&paymentReported=true`);
                }, 2000);
                return () => clearTimeout(timer);
            }
        }, [status, orderId, activePhone, navigate]);

        return () => {
            clearTimeout(timeoutId);
            unsubscribe();
        };

    }, [orderId, phone, searchParams, status, activePhone, navigate]);

    const getPaypalLink = () => {
        if (!paymentData) return '#';
        const amount = Math.round(paymentData.commission);
        const email = paymentData.paypalEmail;
        if (!email) return '#';
        // Improved PayPal link with proper formatting
        return `https://www.paypal.com/cgi-bin/webscr?cmd=_xclick&business=${encodeURIComponent(email)}&currency_code=ILS&amount=${amount}&item_name=${encodeURIComponent(`עמלת תחנה - הזמנה ${orderId}`)}&return=${encodeURIComponent(window.location.origin + '/#/payment?orderId=' + orderId + '&phone=' + phone + '&status=success')}`;
    };

    const handleCopyPhone = (e: React.MouseEvent) => {
        e.stopPropagation(); // Avoid flipping when clicking copy
        if (paymentData?.paymentPhone) {
            navigator.clipboard.writeText(paymentData.paymentPhone);
            setToast({ message: 'מספר הטלפון הועתק!', type: 'success' });
        }
    };

    // Robust App Opening Logic
    const handleOpenApp = (app: 'bit' | 'paybox') => {
        const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
        const isAndroid = /android/i.test(userAgent);
        const isIOS = /iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream;

        const config = {
            bit: {
                scheme: 'bit://',
                androidPkg: 'com.bnhp.bit',
                iosId: '1135050012',
                web: 'https://www.bitpay.co.il',
                storeWebAndroid: 'https://play.google.com/store/apps/details?id=com.bnhp.payments.paymentsapp&hl=en',
                storeWebIOS: 'https://apps.apple.com/il/app/bit-%D7%91%D7%99%D7%98/id1182007739'
            },
            paybox: {
                scheme: 'payboxapp://',
                androidPkg: 'com.payboxapp',
                iosId: '925640366',
                web: 'https://www.payboxapp.com/',
                storeWebAndroid: 'https://play.google.com/store/apps/details?id=com.payboxapp',
                storeWebIOS: 'https://apps.apple.com/il/app/paybox-%D7%AA%D7%A9%D7%9C%D7%95%D7%9E%D7%99%D7%9D-%D7%95%D7%94%D7%A2%D7%91%D7%A8%D7%AA-%D7%9B%D7%A1%D7%A3/id895491053'
            }
        }[app];

        if (isAndroid || isIOS) {
            const now = Date.now();
            const storeLink = isAndroid ? config.storeWebAndroid : config.storeWebIOS;

            setTimeout(() => {
                if (Date.now() - now < 2500) {
                    window.location.href = storeLink;
                }
            }, 1000);

            window.location.href = config.scheme;
        } else {
            window.open(config.web, '_blank');
        }
    };

    if (status === 'loading') {
        return (
            <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4" dir="rtl">
                <div className="w-16 h-16 border-4 border-slate-700 border-t-amber-400 rounded-full animate-spin mb-4"></div>
                <p className="font-bold text-slate-400 animate-pulse">מכין את דף התשלום המאובטח...</p>
            </div>
        );
    }

    if (status === 'expired') {
        return (
            <div className="min-h-screen bg-red-600 flex flex-col items-center justify-center p-6 font-sans text-center text-white" dir="rtl">
                <XCircle className="text-white/80 mb-6 mx-auto" size={80} strokeWidth={1.5} />
                <h2 className="text-3xl font-black mb-4">הזמן לתשלום עבר</h2>
                <p className="text-red-100 mb-10 text-lg max-w-xs mx-auto">ההזמנה בוטלה וחזרה למאגר. נא לנסות לקחת הזמנה אחרת.</p>
                <button
                    onClick={() => {
                        if ((window as any).Telegram?.WebApp) {
                            (window as any).Telegram.WebApp.close();
                        } else {
                            window.close();
                        }
                    }}
                    className="w-full max-w-xs py-5 bg-white text-red-700 rounded-2xl font-black text-xl hover:bg-red-50 transition shadow-xl"
                >
                    סגור חלון
                </button>
            </div>
        );
    }

    if (status === 'error') {
        return (
            <div className="min-h-screen bg-red-600 flex flex-col items-center justify-center p-6 font-sans text-center text-white" dir="rtl">
                <AlertTriangle className="text-white/80 mb-6 mx-auto" size={80} />
                <h2 className="text-3xl font-black mb-4">תקלה בתשלום</h2>
                <p className="text-red-100 mb-10 text-lg max-w-xs mx-auto">{errorMessage || 'אירעה שגיאה. נסה שוב מאוחר יותר.'}</p>
                <button
                    onClick={() => navigate('/')}
                    className="w-full max-w-xs py-5 bg-white text-red-700 rounded-2xl font-black text-xl hover:bg-red-50 transition shadow-xl flex items-center justify-center gap-2"
                >
                    <ArrowLeft size={18} /> חזרה לדף הבית
                </button>
            </div>
        );
    }

    if (status === 'waiting_approval') {
        return (
            <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 font-sans" dir="rtl">
                <div className="bg-slate-800 text-white p-10 rounded-[2.5rem] shadow-2xl border border-slate-700 max-w-md w-full text-center animate-in fade-in duration-500">
                    <div className="w-24 h-24 bg-amber-500/10 border border-amber-500/20 rounded-full flex items-center justify-center mx-auto mb-8 relative">
                        <Loader2 className="text-amber-500 animate-spin" size={48} />
                    </div>
                    <h2 className="text-2xl font-black text-white mb-4">ממתין לאישור התחנה...</h2>
                    <p className="text-slate-400 mb-8 font-medium">דיווחת על ביצוע התשלום. המערכת ממתינה לאישור הסדרן.<br />המסך יתעדכן אוטומטית ברגע שהתשלום יאושר.</p>

                    <div className="space-y-4">
                        <div className="p-4 bg-amber-500/10 text-amber-500 rounded-xl border border-amber-500/20 text-xs text-slate-300">
                            נבדק מול השרת כל 5 שניות...
                        </div>

                        {paymentData?.paymentPhone && (
                            <a
                                href={`https://wa.me/${paymentData.paymentPhone.replace(/\D/g, '')}?text=${encodeURIComponent('היי, שילמתי על הזמנה ' + orderId + ' ומחכה לאישור')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block w-full py-3 px-4 bg-green-50 text-green-700 rounded-xl font-bold text-sm border border-green-100 hover:bg-green-100 transition"
                            >
                                💬 שלח הודעה לסדרן
                            </a>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    if (status === 'success') {
        return (
            <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 font-sans" dir="rtl">
                <div className="bg-slate-800 text-white p-10 rounded-[3rem] shadow-2xl border border-emerald-500/30 max-w-md w-full text-center">
                    <div className="w-24 h-24 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-8 animate-in zoom-in">
                        <CheckCircle className="text-emerald-500" size={48} />
                    </div>
                    <h2 className="text-3xl font-black text-white mb-4">תשלום אושר! ✅</h2>
                    <p className="text-slate-400 mb-8 leading-relaxed">מועבר לדף סיום הנסיעה...</p>
                    <div className="w-16 h-16 border-4 border-slate-700 border-t-emerald-500 rounded-full animate-spin mx-auto"></div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-900 py-8 px-4 font-sans flex flex-col justify-center text-white" dir="rtl">
            <div className="max-w-md mx-auto w-full">
                <style>{`
                    .perspective-1000 { perspective: 1000px; }
                `}</style>
                <div className="text-center mb-6">
                    <h1 className="text-3xl font-black text-white mb-2">תשלום עמלה</h1>
                    <p className="text-slate-400 font-bold">הזמנה <span className="font-mono bg-slate-800 px-2 py-0.5 rounded-md border border-slate-600">#{orderId}</span></p>
                </div>

                <div className="bg-slate-800 text-white rounded-[2.5rem] p-8 shadow-2xl border border-slate-700 text-center relative overflow-hidden mb-6 animate-in slide-in-from-bottom-4 duration-500">
                    <div className="absolute top-0 left-0 h-1.5 bg-yellow-400 transition-all duration-1000 ease-out" style={{ width: `${((timeLeft || 0) / 600) * 100}%` }}></div>

                    <p className="text-slate-400 text-xs font-black tracking-widest uppercase mb-2 mt-2">סכום לתשלום</p>
                    <p className="text-6xl font-black text-slate-900 tracking-tighter mb-8 drop-shadow-sm">₪{Math.round(paymentData?.commission || 0)}</p>

                    <div className="grid grid-cols-2 gap-4 mb-6">
                        <button onClick={() => handleOpenApp('bit')} className="py-4 bg-teal-50 text-teal-600 rounded-2xl font-black text-xl border border-teal-100 hover:bg-teal-100 transition shadow-sm flex items-center justify-center">
                            BIT
                        </button>
                        <button onClick={() => handleOpenApp('paybox')} className="py-4 bg-blue-50 text-blue-600 rounded-2xl font-black text-xl border border-blue-100 hover:bg-blue-100 transition shadow-sm flex items-center justify-center">
                            PayBox
                        </button>
                    </div>

                    <div className="flex items-center justify-between bg-slate-50 p-4 rounded-2xl border border-slate-100 mb-8 cursor-pointer hover:bg-slate-100 transition group" onClick={handleCopyPhone}>
                        <span className="text-2xl font-black text-slate-800 tracking-widest font-mono">{paymentData?.paymentPhone || '...'}</span>
                        <div className="w-10 h-10 bg-white shadow-sm rounded-xl flex items-center justify-center text-slate-400 group-hover:text-yellow-500 transition-colors">
                            <Copy size={20} />
                        </div>
                    </div>

                    <button
                        onClick={async () => {
                            setStatus('loading');
                            try {
                                const res = await markPaymentCompleted({ orderId: orderId!, phone: activePhone });
                                if (res.ok) {
                                    navigate(`/ride/${orderId}?phone=${activePhone}&paymentReported=true`);
                                } else {
                                    setStatus('error');
                                    setErrorMessage(res.error || 'הנסיעה בוטלה מהחשבון שלך.');
                                }
                            } catch (e) {
                                setStatus('error');
                                setErrorMessage('שגיאת תקשורת במערכת.');
                            }
                        }}
                        className="w-full py-5 bg-green-500 text-white rounded-2xl font-black text-xl shadow-[0_10px_20px_-10px_rgba(34,197,94,0.5)] hover:bg-green-600 transition active:scale-95 flex items-center justify-center gap-3 mb-6"
                    >
                        <CheckCircle size={24} />
                        העברתי, אשר הזמנה
                    </button>

                    <div className={`flex items-center justify-center gap-2 text-xl font-black font-mono tracking-tighter ${(timeLeft || 0) < 60 ? 'text-red-500 animate-pulse' : 'text-slate-400'}`}>
                        <Clock className={(timeLeft || 0) < 60 ? 'animate-bounce' : ''} size={20} />
                        {Math.floor((timeLeft || 0) / 60)}:{String((timeLeft || 0) % 60).padStart(2, '0')}
                    </div>
                </div>

                <a
                    href={getPaypalLink()}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                        if (!paymentData?.paypalEmail) {
                            e.preventDefault();
                            setToast({ message: 'מייל PayPal לא מוגדר במערכת.', type: 'error' });
                        }
                    }}
                    className="bg-white rounded-[2rem] p-5 shadow-sm border border-slate-100 flex items-center justify-center gap-4 transition-all hover:bg-blue-50/50 hover:border-blue-100 group mb-6"
                >
                    <CreditCard size={24} className="text-slate-400 group-hover:text-blue-500 transition" />
                    <span className="font-bold text-slate-600 group-hover:text-blue-700 transition">שלם באשראי או ב-PayPal</span>
                </a>

                <div className="flex gap-4 px-2">
                    <button
                        onClick={() => navigate(`/ride/${orderId}?phone=${phone}`)}
                        className="flex-1 py-4 bg-transparent text-slate-500 font-bold rounded-2xl border border-slate-200 hover:bg-slate-100 transition flex items-center justify-center gap-2"
                    >
                        ביטול <ArrowLeft size={18} className="translate-y-px" />
                    </button>
                    <button
                        onClick={() => {
                            if ((window as any).Telegram?.WebApp) {
                                (window as any).Telegram.WebApp.close();
                            } else {
                                window.close();
                            }
                        }}
                        className="flex-1 py-4 text-slate-400 font-bold hover:bg-slate-100 rounded-2xl transition text-sm flex items-center justify-center gap-2"
                    >
                        סגור חלון
                    </button>
                </div>
            </div>

            {/* Toast Notification */}
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
        </div>
    );
};
