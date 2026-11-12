import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { Helmet, HelmetProvider } from 'react-helmet-async';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { sendToBackend } from '../services/passengerApi';
import { completeWhatsAppLogin, startWhatsAppLogin, waitForWhatsAppLogin, WhatsAppLoginSession } from '../services/whatsappLogin';
import { normalizePhone, isValidPhone } from '../utils/phone';
import { PASSENGER_ROUTES } from '../config/routes';
import { PassengerI18nProvider, usePassengerI18n } from '../config/passengerI18n';
import { PassengerLanguageSwitcher } from '../components/PassengerLanguageSwitcher';
import { Car, User, MapPin, Bell, ArrowLeft, Loader2, AlertCircle, LogOut, Clock, ShieldCheck, MapIcon, ChevronLeft, ArrowUpLeft, CircleDollarSign, Route as RouteIcon, CarFront, Volume2 } from 'lucide-react';
import { RateRide } from '../pages/RateRide';
import { TaxiLoadingScreen } from '../components/TaxiLoadingScreen';
import { blogArticles } from '../data/blogArticles';
import { useMasterContent } from '../services/masterContent';

// Lazy-loaded pages
const CustomerOrder = lazy(() => import('../pages/CustomerOrder').then(m => ({ default: m.CustomerOrder })));
const OrderStatus = lazy(() => import('../pages/OrderStatus').then(m => ({ default: m.OrderStatus })));
const PassengerProfile = lazy(() => import('../pages/PassengerProfile').then(m => ({ default: m.PassengerProfile })));
const PrivacyPolicy = lazy(() => import('../pages/PrivacyPolicy').then(m => ({ default: m.PrivacyPolicy })));
const SmartUIPreview = lazy(() => import('../pages/SmartUIPreview').then(m => ({ default: m.SmartUIPreview })));
const CompareTaxis = lazy(() => import('../pages/CompareTaxis').then(m => ({ default: m.CompareTaxis })));
const FAQ = lazy(() => import('../pages/FAQ').then(m => ({ default: m.FAQ })));
const Blog = lazy(() => import('../pages/Blog').then(m => ({ default: m.Blog })));
const BlogPost = lazy(() => import('../pages/BlogPost').then(m => ({ default: m.BlogPost })));
const About = lazy(() => import('../pages/About').then(m => ({ default: m.About })));
const Services = lazy(() => import('../pages/Services').then(m => ({ default: m.Services })));
const NotFound = lazy(() => import('../pages/NotFound').then(m => ({ default: m.NotFound })));
const LoadingSpinner: React.FC = () => {
    const { t, direction } = usePassengerI18n();
    return <TaxiLoadingScreen label={t('טוען...')} theme="light" dir={direction} />;
};

const PassengerRouteEffects: React.FC = () => {
    const { pathname } = useLocation();
    const { t } = usePassengerI18n();
    const routePath = pathname.replace(/\/+$/, '') || '/';
    const indexablePaths = [
        PASSENGER_ROUTES.home,
        PASSENGER_ROUTES.about,
        PASSENGER_ROUTES.services,
        PASSENGER_ROUTES.compare,
        PASSENGER_ROUTES.faq,
        PASSENGER_ROUTES.blog
    ];
    const isIndexable = indexablePaths.includes(routePath as typeof indexablePaths[number])
        || blogArticles.some(article => routePath === `${PASSENGER_ROUTES.blog}/${article.slug}`);
    const isHome = routePath === PASSENGER_ROUTES.home;
    const homeTitle = `${t('הזמנת מונית')} | TAXIPRO`;
    const homeDescription = 'תכנון והזמנת נסיעה באמצעות TAXIPRO. מזינים נקודת איסוף ויעד, בודקים את פרטי הנסיעה ואת המחיר המחושב לפני שליחת הבקשה.';
    const homeUrl = 'https://taxi-pro-il.netlify.app/';
    const brandImageUrl = `${homeUrl}branding/taxipro-og-image.png`;

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
    }, [pathname]);

    const title = routePath.startsWith('/blog/')
        ? t('מגזין TAXIPRO')
        : routePath === PASSENGER_ROUTES.order
            ? t('הזמנת מונית')
            : routePath === PASSENGER_ROUTES.trackOrder
                ? t('מעקב נסיעה')
                : routePath === PASSENGER_ROUTES.profile
                    ? t('הפרופיל שלי')
                    : routePath === PASSENGER_ROUTES.rateRide
                        ? t('דירוג נסיעה')
                        : routePath === PASSENGER_ROUTES.privacyPolicy
                            ? t('פרטיות נוסעים')
                            : routePath === PASSENGER_ROUTES.about
                                ? t('אודות TAXIPRO')
                                : routePath === PASSENGER_ROUTES.services
                                    ? t('השירותים שלנו')
                                    : routePath === PASSENGER_ROUTES.faq
                                        ? t('שאלות נפוצות')
                                        : routePath === PASSENGER_ROUTES.compare
                                            ? t('אפשרויות הנסיעה')
                                            : routePath === PASSENGER_ROUTES.blog
                                                ? t('מגזין המוניות')
                                                : routePath === PASSENGER_ROUTES.home
                                                    ? t('הזמנת מונית')
                                                    : t('העמוד לא נמצא');

    return (
        <Helmet>
            <title>{title} | TAXIPRO</title>
            {isHome && (
                <>
                    <meta name="description" content={homeDescription} />
                    <link rel="canonical" href={homeUrl} />
                    <meta property="og:type" content="website" />
                    <meta property="og:url" content={homeUrl} />
                    <meta property="og:title" content={homeTitle} />
                    <meta property="og:description" content={homeDescription} />
                    <meta property="og:image" content={brandImageUrl} />
                    <meta property="og:image:type" content="image/png" />
                    <meta property="og:image:width" content="1200" />
                    <meta property="og:image:height" content="630" />
                    <meta property="og:image:alt" content="TAXIPRO — נסיעות חכמות, יחד ובקלות" />
                    <meta name="twitter:card" content="summary_large_image" />
                    <meta name="twitter:image" content={brandImageUrl} />
                    <meta name="twitter:image:alt" content="TAXIPRO — נסיעות חכמות, יחד ובקלות" />
                    <script type="application/ld+json">
                        {JSON.stringify({
                            '@context': 'https://schema.org',
                            '@graph': [
                                {
                                    '@type': 'Organization',
                                    '@id': `${homeUrl}#organization`,
                                    name: 'TAXIPRO',
                                    url: homeUrl,
                                    logo: {
                                        '@type': 'ImageObject',
                                        url: `${homeUrl}branding/taxipro-logo-flat.svg`
                                    }
                                },
                                {
                                    '@type': 'WebSite',
                                    '@id': `${homeUrl}#website`,
                                    name: 'TAXIPRO',
                                    url: homeUrl,
                                    inLanguage: 'he-IL'
                                }
                            ]
                        })}
                    </script>
                </>
            )}
            {!isIndexable && <meta name="robots" content="noindex, nofollow" />}
        </Helmet>
    );
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
    const [phone, setPhone] = useState(localStorage.getItem('taxi_passenger_phone'));
    const [token, setToken] = useState(localStorage.getItem('taxi_passenger_token'));

    useEffect(() => {
        const syncFromStorage = () => {
            setPhone(localStorage.getItem('taxi_passenger_phone'));
            setToken(localStorage.getItem('taxi_passenger_token'));
        };
        
        syncFromStorage();
        window.addEventListener('storage', syncFromStorage);
        return () => window.removeEventListener('storage', syncFromStorage);
    }, []);

    useEffect(() => {
        if (!phone) {
            setIsAuthorized(false);
            return;
        }
        let cancelled = false;
        // Verify token with server
        sendToBackend('verifyPassengerToken', { phone, token })
            .then(res => {
                if (!cancelled) setIsAuthorized(res.ok);
            })
            .catch(() => {
                if (!cancelled) setIsAuthorized(false);
            });
        return () => { cancelled = true; };
    }, [phone, token]);

    if (isAuthorized === null) return null; // Loading state
    if (!isAuthorized) return <Navigate to={PASSENGER_ROUTES.home} replace />;
    return <>{children}</>;
};

const OrderRouteRedirect = () => <Navigate to={PASSENGER_ROUTES.order} replace />;

const PassengerRideDetailsRedirect: React.FC = () => {
    const { orderId } = useParams<{ orderId: string }>();
    if (!orderId) return <Navigate to={PASSENGER_ROUTES.profile} replace />;
    return <Navigate to={`${PASSENGER_ROUTES.trackOrder}?orderId=${encodeURIComponent(orderId)}`} replace />;
};

// ==========================================
// REDESIGNED: Passenger Landing Page (Native Mobile UX)
// ==========================================
const PassengerLanding: React.FC = () => {
    const navigate = useNavigate();
    const { t, direction, language } = usePassengerI18n();
    const masterContent = useMasterContent('passenger');
    const translatedContent = (key: string, fallback: string) => masterContent[`${key}.${language}`] ?? fallback;
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [authStep, setAuthStep] = useState<'welcome' | 'phone' | 'whatsapp'>('welcome');
    const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
    const [phone, setPhone] = useState('');
    const [name, setName] = useState('');
    const [authSession, setAuthSession] = useState<WhatsAppLoginSession | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [welcomePlayed, setWelcomePlayed] = useState(false);
    const [welcomePlaying, setWelcomePlaying] = useState(false);
    const [welcomeSpeechError, setWelcomeSpeechError] = useState('');
    const welcomeAudioRef = useRef<HTMLAudioElement>(null);
    const welcomeAudioStartedRef = useRef(false);
    const welcomeAttemptRef = useRef(false);
    const welcomeFallbackStartedRef = useRef(false);
    const welcomeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

    const finishWelcomeGreeting = () => {
        welcomeAttemptRef.current = false;
        setWelcomePlaying(false);
        setWelcomePlayed(true);
        setWelcomeSpeechError('');
    };

    const failWelcomeGreeting = (message: string) => {
        welcomeAttemptRef.current = false;
        setWelcomePlaying(false);
        setWelcomePlayed(false);
        setWelcomeSpeechError(t(message));
    };

    const playSpeechFallback = () => {
        if (welcomeFallbackStartedRef.current || welcomeAudioStartedRef.current) return;
        welcomeFallbackStartedRef.current = true;
        welcomeAudioRef.current?.pause();
        if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
            failWelcomeGreeting('לא ניתן להשמיע את הברכה. נסו שוב.');
            return;
        }

        try {
            window.speechSynthesis.cancel();
            const greeting = new SpeechSynthesisUtterance('שמחים שבחרתם בנו. מוזמנים למלא את ההזמנה ולצאת לדרך.');
            greeting.lang = 'he-IL';
            const voices = window.speechSynthesis.getVoices();
            const hebrewVoice = voices.find(voice => voice.lang.toLowerCase() === 'he-il' && /asaf/i.test(voice.name))
                ?? voices.find(voice => voice.lang.toLowerCase() === 'he-il');
            if (hebrewVoice) greeting.voice = hebrewVoice;
            greeting.onstart = () => setWelcomePlaying(true);
            greeting.onend = finishWelcomeGreeting;
            greeting.onerror = () => failWelcomeGreeting('לא ניתן להשמיע את הברכה. נסו שוב.');
            welcomeUtteranceRef.current = greeting;
            window.speechSynthesis.speak(greeting);
        } catch (speechError) {
            console.warn('[PassengerLanding] Welcome speech fallback failed:', speechError);
            failWelcomeGreeting('לא ניתן להשמיע את הברכה. נסו שוב.');
        }
    };

    const playWelcomeGreeting = () => {
        if (welcomePlayed || welcomeAttemptRef.current) return;
        const audio = welcomeAudioRef.current;
        if (!audio) {
            failWelcomeGreeting('לא ניתן להשמיע את הברכה. נסו שוב.');
            return;
        }

        welcomeAttemptRef.current = true;
        welcomeAudioStartedRef.current = false;
        welcomeFallbackStartedRef.current = false;
        setWelcomePlaying(true);
        setWelcomeSpeechError('');
        try {
            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
            audio.currentTime = 0;
        } catch (resetError) {
            console.warn('[PassengerLanding] Could not reset welcome playback:', resetError);
        }

        try {
            const playResult = audio.play();
            void playResult.catch(error => {
                console.warn('[PassengerLanding] Welcome audio could not be played:', error);
                if (!welcomeAudioStartedRef.current) playSpeechFallback();
                else failWelcomeGreeting('לא ניתן להשמיע את הברכה. נסו שוב.');
            });
        } catch (audioError) {
            console.warn('[PassengerLanding] Welcome audio playback failed:', audioError);
            playSpeechFallback();
        }
    };

    const handleWelcomeAudioPlaying = () => {
        welcomeAudioStartedRef.current = true;
        welcomeUtteranceRef.current = null;
        setWelcomePlaying(true);
        setWelcomeSpeechError('');
    };

    const handleWelcomeAudioEnded = () => {
        welcomeUtteranceRef.current = null;
        finishWelcomeGreeting();
    };

    const handleWelcomeAudioError = () => {
        if (!welcomeAttemptRef.current) return;
        if (!welcomeAudioStartedRef.current) {
            playSpeechFallback();
            return;
        }
        failWelcomeGreeting('לא ניתן להשמיע את הברכה. נסו שוב.');
    };

    useEffect(() => () => {
        welcomeAudioRef.current?.pause();
        welcomeUtteranceRef.current = null;
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    }, []);

    useEffect(() => {
        const stored = localStorage.getItem('taxi_passenger_phone');
        if (stored) setIsLoggedIn(true);
    }, []);

    const handleStartWhatsAppLogin = async () => {
        if (authMode === 'register' && (!name || name.length < 2)) {
            setError(t('נא להזין שם מלא'));
            return;
        }
        if (!isValidPhone(phone)) {
            setError(t('מספר טלפון לא תקין'));
            return;
        }
        const whatsappWindow = window.open('about:blank', '_blank');
        if (!whatsappWindow) {
            setError(t('יש לאפשר פתיחת חלונות כדי להמשיך לוואטסאפ'));
            return;
        }
        setIsLoading(true);
        setError('');
        try {
            const session = await startWhatsAppLogin(normalizePhone(phone), 'passenger');
            whatsappWindow.opener = null;
            whatsappWindow.location.href = session.waLink;
            setAuthSession(session);
            setAuthStep('whatsapp');
        } catch (error) {
            whatsappWindow.close();
            setError(error instanceof Error ? error.message : t('שגיאה בהתחברות לוואטסאפ'));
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
                const response = await completeWhatsAppLogin<{ phone: string; token: string }>(
                    authSession.sessionId,
                    'passenger',
                    authMode === 'register' ? name : undefined
                );
                if (!response.ok || !response.data?.phone || !response.data?.token) {
                    throw new Error(response.error || t('לא ניתן להשלים את ההתחברות'));
                }
                const verifiedPhone = normalizePhone(response.data.phone);
                if (!isValidPhone(verifiedPhone)) throw new Error(t('מספר הטלפון המאומת אינו תקין'));
                localStorage.setItem('taxi_passenger_phone', verifiedPhone);
                localStorage.setItem('taxi_passenger_token', response.data.token);
                if (authMode === 'register') {
                    localStorage.setItem('taxi_passenger_profile', JSON.stringify({
                        name, phone: verifiedPhone, totalRides: 0, memberSince: new Date().toISOString()
                    }));
                }
                setAuthSession(null);
                setIsLoggedIn(true);
                navigate(PASSENGER_ROUTES.order);
            } catch (error) {
                if (controller.signal.aborted) return;
                setAuthSession(null);
                setAuthStep('phone');
                setError(error instanceof Error ? error.message : t('שגיאה באימות וואטסאפ'));
            } finally {
                if (!controller.signal.aborted) setIsLoading(false);
            }
        })();
        return () => controller.abort();
    }, [authSession?.sessionId]);

    const handleLogout = () => {
        localStorage.removeItem('taxi_passenger_phone');
        localStorage.removeItem('taxi_passenger_token');
        localStorage.removeItem('taxi_passenger_profile');
        setIsLoggedIn(false);
        setAuthStep('welcome');
        setPhone('');
        setAuthSession(null);
    };

    // Dashboard State
    if (isLoggedIn) {
        const profileRaw = localStorage.getItem('taxi_passenger_profile');
        let profile = { name: "נוסע", totalRides: 0 };
        if (profileRaw) {
            try {
                const savedProfile = JSON.parse(profileRaw);
                profile = {
                    name: typeof savedProfile.name === 'string' && savedProfile.name.trim() ? savedProfile.name : 'נוסע',
                    totalRides: Number.isFinite(Number(savedProfile.totalRides)) ? Number(savedProfile.totalRides) : 0
                };
            } catch {
                profile = { name: 'נוסע', totalRides: 0 };
            }
        }
        return (
            <div className="passenger-home min-h-screen pb-24 font-sans text-slate-900" dir={direction}>
                <div className="passenger-home-statusbar h-10 bg-slate-900" aria-hidden="true"></div>

                <header className="passenger-home-header bg-slate-900 text-white px-6 pb-12 pt-4 rounded-b-[2.5rem] shadow-2xl relative overflow-hidden">
                    <div className="absolute -top-10 -right-10 w-40 h-40 bg-yellow-400 opacity-10 rounded-full blur-3xl"></div>
                    <div className="passenger-home-inner relative z-10">
                        <div className="flex justify-between items-center mb-6 gap-4">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 bg-yellow-400 rounded-2xl flex items-center justify-center text-slate-900 shadow-lg shrink-0 overflow-hidden">
                                    <img src="/branding/taxipro-icon.svg" alt="" aria-hidden="true" className="h-full w-full object-cover" />
                                </div>
                                <div>
                                    <p className="text-slate-300 text-xs font-bold uppercase tracking-widest">TAXIPRO</p>
                                    <h1 className="text-xl sm:text-2xl font-black">{t('שלום')}, {profile.name.trim().split(/\s+/)[0] || t('נוסע')}</h1>
                                </div>
                            </div>
                            <div className="flex gap-2 shrink-0">
                                <Link to={PASSENGER_ROUTES.profile} aria-label={t('מעבר לפרופיל ולהתראות')} className="w-11 h-11 bg-white/10 hover:bg-white/15 rounded-full flex items-center justify-center transition-colors">
                                    <Bell size={18} />
                                </Link>
                                <button onClick={handleLogout} aria-label={t('התנתקות')} className="w-11 h-11 bg-red-500/20 text-red-300 hover:bg-red-500/30 rounded-full flex items-center justify-center transition-colors">
                                    <LogOut size={18} />
                                </button>
                            </div>
                        </div>

                        <div className="passenger-home-summary bg-white/5 border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <Clock className="text-yellow-400" size={18} />
                                <span className="text-sm font-bold">{t('הנסיעות שלך במקום אחד')}</span>
                            </div>
                            <div className="flex items-center gap-2 text-sm font-bold text-slate-200">
                                <span className="text-xl font-black text-white">{profile.totalRides}</span>
                                <span>{t('נסיעות בחשבון')}</span>
                            </div>
                        </div>
                    </div>
                </header>

                <main className="passenger-home-content max-w-6xl mx-auto px-4 sm:px-6 -mt-8 relative z-20 space-y-4">
                    <Link to={PASSENGER_ROUTES.order} className="passenger-home-order-cta group bg-yellow-400 p-6 rounded-3xl shadow-xl shadow-yellow-400/20 flex items-center gap-5 active:scale-95 transition-all">
                        <div className="w-16 h-16 bg-slate-900 rounded-2xl flex items-center justify-center text-yellow-400 shadow-inner">
                            <MapPin size={32} strokeWidth={2.5} />
                        </div>
                        <div className="flex-1">
                            <h2 className="text-2xl font-black text-slate-900 leading-tight">{t('לאן נוסעים?')}</h2>
                            <p className="text-slate-700 text-sm font-bold">{t('ממשיכים להזמנת נסיעה')}</p>
                        </div>
                        <div className="w-10 h-10 bg-white/30 rounded-full flex items-center justify-center text-slate-900 group-hover:translate-x-[-5px] transition-transform">
                            <ChevronLeft size={24} strokeWidth={3} />
                        </div>
                    </Link>

                    <div className="grid grid-cols-2 gap-4">
                        <Link to={PASSENGER_ROUTES.trackOrder} className="passenger-home-shortcut bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col items-center text-center gap-2 active:scale-95 transition-all">
                            <div className="w-12 h-12 bg-blue-50 text-blue-500 rounded-xl flex items-center justify-center mb-1">
                                <Clock size={24} />
                            </div>
                            <span className="font-black text-sm">{t('מעקב נסיעה')}</span>
                            <span className="text-[10px] text-slate-600 font-bold">{t('צפה בהזמנות פעילות')}</span>
                        </Link>
                        <Link to={PASSENGER_ROUTES.profile} className="passenger-home-shortcut bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col items-center text-center gap-2 active:scale-95 transition-all">
                            <div className="w-12 h-12 bg-purple-50 text-purple-500 rounded-xl flex items-center justify-center mb-1">
                                <User size={24} />
                            </div>
                            <span className="font-black text-sm">{t('הפרופיל שלי')}</span>
                            <span className="text-[10px] text-slate-600 font-bold">{t('הגדרות והיסטוריה')}</span>
                        </Link>
                    </div>
                </main>

                <section className="passenger-home-secondary max-w-6xl mx-auto px-4 sm:px-6 mt-8">
                    <div className="bg-slate-900 rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-lg">
                        <div className="relative z-10">
                            <p className="text-amber-300 text-xs font-black tracking-widest mb-2">{t('TAXIPRO · הדרך הפשוטה להזמין')}</p>
                            <h2 className="text-xl sm:text-2xl font-black mb-2">{t('יודעים לאן? אנחנו נעזור עם הדרך.')}</h2>
                            <p className="text-slate-200 text-sm leading-relaxed mb-5 max-w-2xl">{t('מזינים נקודת איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה.')}</p>
                            <Link to={PASSENGER_ROUTES.faq} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-400 px-5 py-2 text-sm font-black text-slate-950 hover:bg-amber-300 transition-colors">
                                {t('איך זה עובד?')}
                                <ArrowUpLeft size={16} aria-hidden="true" />
                            </Link>
                        </div>
                        <RouteIcon className="absolute -bottom-8 left-4 h-32 w-32 text-white/10 rotate-12" aria-hidden="true" />
                    </div>
                </section>

                <nav aria-label={t('ניווט ראשי לנוסע')} className="passenger-bottom-nav fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-xl border-t border-slate-200 pb-safe z-50 px-6">
                    <div className="max-w-3xl mx-auto flex justify-between py-3">
                        <Link to={PASSENGER_ROUTES.home} aria-current="page" className="flex flex-col items-center gap-1 text-amber-800">
                            <div className="w-12 h-6 bg-yellow-100 rounded-full flex items-center justify-center mb-0.5">
                                <Car size={20} strokeWidth={2.5} />
                            </div>
                            <span className="text-xs font-black uppercase tracking-wider">{t('ראשי')}</span>
                        </Link>
                        <Link to={PASSENGER_ROUTES.order} className="flex flex-col items-center gap-1 text-slate-700 hover:text-amber-800 transition-colors">
                            <MapIcon size={20} />
                            <span className="text-xs font-bold uppercase tracking-wider">{t('הזמנה')}</span>
                        </Link>
                        <Link to={PASSENGER_ROUTES.profile} className="flex flex-col items-center gap-1 text-slate-700 hover:text-amber-800 transition-colors">
                            <User size={20} />
                            <span className="text-xs font-bold uppercase tracking-wider">{t('פרופיל')}</span>
                        </Link>
                    </div>
                </nav>
            </div>
        );
    }

    // Auth Flow (Native App Style)
    return (
        <div className={`passenger-auth min-h-screen font-sans relative ${authStep === 'welcome' ? 'passenger-auth-welcome' : ''}`} dir={direction}>

            {authStep === 'welcome' && (
                <main className="passenger-welcome-shell">
                    <section className="passenger-welcome-hero">
                        <div className="passenger-welcome-brand">
                            <div className="passenger-brand-mark" aria-hidden="true">
                                <img src="/branding/taxipro-icon.svg" alt="" className="h-full w-full rounded-[inherit] object-cover" />
                            </div>
                            <span>TAXIPRO <span className="passenger-brand-separator">/</span> {t('נסיעה בראש שקט')}</span>
                        </div>
                        <div className="passenger-welcome-copy">
                            <p className="passenger-kicker"><span></span> {translatedContent('home.hero.eyebrow', t('הדרך שלך מתחילה כאן'))}</p>
                            <h1>{translatedContent('home.hero.title.first', t('מונית בדרך.'))}<br /><span>{translatedContent('home.hero.title.second', t('המחיר ברור.'))}</span></h1>
                            <p className="passenger-welcome-description">{translatedContent('home.hero.description', t('מזינים איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה — בתהליך פשוט וברור.'))}</p>
                            <audio
                                ref={welcomeAudioRef}
                                src="/audio/speech.mp3"
                                preload="auto"
                                aria-hidden="true"
                                onPlaying={handleWelcomeAudioPlaying}
                                onEnded={handleWelcomeAudioEnded}
                                onError={handleWelcomeAudioError}
                            />
                            <button
                                                type="button"
                                                onClick={playWelcomeGreeting}
                                                disabled={welcomePlayed || welcomePlaying}
                                                className="passenger-welcome-speech-button"
                            >
                                                <Volume2 size={18} aria-hidden="true" />
                                                {welcomePlayed ? t('הברכה הושמעה') : welcomePlaying ? t('משמיעים ברכה...') : t('השמעת ברכת פתיחה')}
                            </button>
                            {welcomeSpeechError && <p className="passenger-welcome-speech-error" role="alert">{welcomeSpeechError}</p>}
                            <div className="passenger-benefit-list">
                                <div><CircleDollarSign size={18} aria-hidden="true" /><span>{t('פרטי מחיר לפני שליחת ההזמנה')}</span></div>
                                <div><MapPin size={18} aria-hidden="true" /><span>{t('איסוף ויעד במקום אחד')}</span></div>
                                <div><ShieldCheck size={18} aria-hidden="true" /><span>{t('מעקב ועדכונים על מצב הנסיעה')}</span></div>
                            </div>
                        </div>
                        <div className="passenger-route-visual" aria-hidden="true">
                            <div className="passenger-route-heading"><span>{t('המסלול שלך')}</span><span>01 — 02</span></div>
                            <div className="passenger-route-stop"><i className="passenger-route-dot passenger-route-dot-start"></i><div><small>{t('איסוף')}</small><strong>{t('הנקודה שלך')}</strong></div><MapPin size={18} /></div>
                            <div className="passenger-route-connector"></div>
                            <div className="passenger-route-stop"><i className="passenger-route-dot passenger-route-dot-end"></i><div><small>{t('יעד')}</small><strong>{t('הדרך פתוחה')}</strong></div><Car size={18} /></div>
                        </div>
                    </section>

                    <section className="passenger-auth-card">
                        <div className="passenger-auth-card-icon"><ArrowUpLeft size={22} aria-hidden="true" /></div>
                        <p className="passenger-auth-card-eyebrow">{t('מתחילים לנסוע')}</p>
                        <h2>{t('איך תרצו להמשיך?')}</h2>
                        <p className="passenger-auth-card-copy">{t('התחברו לחשבון קיים או צרו חשבון חדש בכמה צעדים.')}</p>
                        <div className="passenger-auth-actions">
                            <button onClick={() => { setAuthMode('login'); setAuthStep('phone'); setError(''); }} className="passenger-primary-button">
                                {t('התחברות לחשבון')}
                                <ArrowLeft size={18} aria-hidden="true" />
                            </button>
                            <button onClick={() => { setAuthMode('register'); setAuthStep('phone'); setError(''); }} className="passenger-secondary-button">
                                <User size={18} aria-hidden="true" />
                                {t('יצירת חשבון חדש')}
                            </button>
                        </div>
                        <p className="passenger-auth-note">{t('הכניסה מאובטחת באמצעות שליחת הודעה מחשבון הוואטסאפ שלך.')}</p>
                        <nav aria-label={t('מידע ושירות לנוסעים')} className="passenger-auth-footer-links">
                            <Link to={PASSENGER_ROUTES.faq}>{t('שאלות נפוצות')}</Link>
                            <Link to={PASSENGER_ROUTES.about}>{t('אודות')}</Link>
                            <Link to={PASSENGER_ROUTES.services}>{t('שירותים')}</Link>
                            <Link to={PASSENGER_ROUTES.privacyPolicy}>{t('פרטיות')}</Link>
                        </nav>
                    </section>
                </main>
            )}

            {(authStep === 'phone' || authStep === 'whatsapp') && (
                <main className="passenger-login-shell">
                    <button onClick={() => {
                        if (authStep === 'whatsapp') {
                            setAuthSession(null);
                            setAuthStep('phone');
                        } else {
                            setAuthStep('welcome');
                        }
                    }} className="passenger-back-button" aria-label={t('חזרה')}>
                        <ArrowLeft className={direction === 'rtl' ? 'rotate-180' : ''} size={24} />
                    </button>

                    <section className="passenger-login-card">
                        <div className="passenger-login-mark"><CarFront size={21} aria-hidden="true" /></div>
                        <p className="passenger-auth-card-eyebrow">{t('TAXIPRO · כניסה מאובטחת')}</p>
                        <h2 className="text-2xl font-semibold mb-2 leading-tight">
                            {authStep === 'phone' ? (authMode === 'register' ? t('בואו נכיר!') : t('ברוכים השבים!')) : t('המתנה לאימות בוואטסאפ')}
                        </h2>
                        <p className="text-slate-500 text-sm font-normal mb-8">
                            {authStep === 'phone'
                                ? t('הזינו את מספר הטלפון שלכם ושלחו הודעת אימות מחשבון הוואטסאפ הזה')
                                : t('שלחו את ההודעה המוכנה בוואטסאפ. נחזור למסך זה ונשלים את ההתחברות אוטומטית.')}
                        </p>

                        <div className="space-y-6">
                            {authStep === 'phone' && authMode === 'register' && (
                                <div>
                                    <label htmlFor="passenger-register-name" className="block text-sm font-bold text-slate-700 mb-2">{t('שם מלא')}</label>
                                    <input id="passenger-register-name" value={name} onChange={e => setName(e.target.value)} placeholder={t('ישראל ישראלי')} autoComplete="name" className="passenger-auth-input w-full h-12 bg-white border border-slate-200 px-3 text-base font-normal outline-none transition-colors placeholder-slate-500" />
                                </div>
                            )}

                            {authStep === 'phone' && (
                                <div>
                                    <label htmlFor="passenger-login-phone" className="block text-sm font-bold text-slate-700 mb-2">{t('מספר טלפון')}</label>
                                    <input id="passenger-login-phone" value={phone} onChange={e => setPhone(e.target.value)} type="tel" dir="ltr" autoComplete="tel" inputMode="tel" placeholder="05X-XXXXXXX" className="passenger-auth-input w-full h-12 bg-white border border-slate-200 px-3 text-base font-medium outline-none transition-colors text-center tracking-wider placeholder-slate-500" />
                                </div>
                            )}

                            {authStep === 'whatsapp' && authSession && (
                                <div>
                                    <a
                                        href={authSession.waLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="passenger-primary-button w-full min-h-12 py-3"
                                    >
                                        {t('פתיחת וואטסאפ ושליחת הודעת אימות')}
                                    </a>
                                </div>
                            )}

                            {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-xl text-sm font-bold flex items-center gap-3"><AlertCircle size={18} /> {error}</div>}
                        </div>
                    <div className="pt-8 space-y-3">
                        <button
                            onClick={authStep === 'phone' ? handleStartWhatsAppLogin : () => {
                                if (authSession) window.open(authSession.waLink, '_blank', 'noopener,noreferrer');
                            }}
                            disabled={isLoading || (authStep === 'whatsapp' && !authSession)}
                            className="passenger-primary-button w-full min-h-12 py-3 disabled:opacity-50"
                        >
                            {isLoading ? <Loader2 className="animate-spin" /> : (authStep === 'phone' ? t('התחברות מהירה בוואטסאפ') : t('פתיחת הודעת האימות שוב'))}
                        </button>
                        {authStep === 'whatsapp' && (
                            <button onClick={() => { setAuthSession(null); setAuthStep('phone'); }} className="w-full min-h-11 py-2 text-slate-600 font-bold hover:text-slate-900 transition-colors">{t('ביטול ושינוי מספר טלפון')}</button>
                        )}
                    </div>
                    </section>
                </main>
            )}
        </div>
    );
};

// ==========================================
// Main Passenger App Shell
// ==========================================
const PassengerAppContent: React.FC = () => {
    const { direction } = usePassengerI18n();
    return (
        <div className="app-shell app-shell-passenger relative" dir={direction}>
            <HelmetProvider>
                <ErrorBoundary>
                    <BrowserRouter>
                        <PassengerRouteEffects />
                        <PassengerLanguageSwitcher />
                        <Suspense fallback={<LoadingSpinner />}>
                            <Routes>
                                <Route path={PASSENGER_ROUTES.home} element={<PassengerLanding />} />
                                <Route path={PASSENGER_ROUTES.order} element={<ProtectedRoute><CustomerOrder /></ProtectedRoute>} />
                                <Route path={PASSENGER_ROUTES.orderLegacy} element={<OrderRouteRedirect />} />
                                <Route path={PASSENGER_ROUTES.trackOrder} element={<ProtectedRoute><OrderStatus /></ProtectedRoute>} />
                                <Route path={PASSENGER_ROUTES.profile} element={<ProtectedRoute><PassengerProfile /></ProtectedRoute>} />
                                <Route path={PASSENGER_ROUTES.rateRide} element={<RateRide />} />
                                <Route path={PASSENGER_ROUTES.rideDetails} element={<ProtectedRoute><PassengerRideDetailsRedirect /></ProtectedRoute>} />
                                <Route path={PASSENGER_ROUTES.privacyPolicy} element={<PrivacyPolicy />} />
                                <Route path={PASSENGER_ROUTES.about} element={<Suspense fallback={<LoadingSpinner />}><About /></Suspense>} />
                                <Route path={PASSENGER_ROUTES.services} element={<Suspense fallback={<LoadingSpinner />}><Services /></Suspense>} />
                                <Route path={PASSENGER_ROUTES.smartPreview} element={import.meta.env.DEV ? <SmartUIPreview /> : <NotFound />} />
                                {/* SEO Public Routes */}
                                <Route path={PASSENGER_ROUTES.compare} element={<Suspense fallback={<LoadingSpinner />}><CompareTaxis /></Suspense>} />
                                <Route path={PASSENGER_ROUTES.faq} element={<Suspense fallback={<LoadingSpinner />}><FAQ /></Suspense>} />
                                <Route path={PASSENGER_ROUTES.blog} element={<Suspense fallback={<LoadingSpinner />}><Blog /></Suspense>} />
                                <Route path={PASSENGER_ROUTES.blogPost} element={<Suspense fallback={<LoadingSpinner />}><BlogPost /></Suspense>} />
                                <Route path="*" element={<NotFound />} />
                            </Routes>
                        </Suspense>
                    </BrowserRouter>
                </ErrorBoundary>
            </HelmetProvider>
        </div>
    );
};

export const PassengerApp: React.FC = () => (
    <PassengerI18nProvider>
        <PassengerAppContent />
    </PassengerI18nProvider>
);
