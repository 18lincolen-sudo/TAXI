import React, { useState, useEffect, lazy, Suspense, useCallback } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { DRIVER_ROUTES } from '../config/routes';
import { TaxiLoadingScreen } from '../components/TaxiLoadingScreen';
import { DriverThemeProvider } from '../components/DriverThemeToggle';

// Lazy-loaded pages
const DriverLogin = lazy(() => import('../pages/DriverLogin').then(m => ({ default: m.DriverLogin })));
const DriverPortal = lazy(() => import('../pages/DriverPortal').then(m => ({ default: m.DriverPortal })));
const DriverRegistration = lazy(() => import('../pages/DriverRegistration').then(m => ({ default: m.DriverRegistration })));
const DriverWhatsAppApproval = lazy(() => import('../pages/DriverWhatsAppApproval').then(m => ({ default: m.DriverWhatsAppApproval })));
const AcceptRide = lazy(() => import('../pages/AcceptRide').then(m => ({ default: m.AcceptRide })));
const CompleteRide = lazy(() => import('../pages/CompleteRide').then(m => ({ default: m.CompleteRide })));
const PaymentPortal = lazy(() => import('../pages/PaymentPortal').then(m => ({ default: m.PaymentPortal })));
const LoadingSpinner: React.FC<{ isDarkTheme: boolean }> = ({ isDarkTheme }) => (
    <TaxiLoadingScreen
        label={'\u05D8\u05D5\u05E2\u05DF \u05D0\u05EA \u05E4\u05D5\u05E8\u05D8\u05DC \u05D4\u05E0\u05D4\u05D2...'}
        theme={isDarkTheme ? 'dark' : 'light'}
        dir="rtl"
    />
);

// Move ProtectedPortal OUTSIDE the main component to prevent remount on every render
const ProtectedPortal: React.FC<{ isAuthenticated: boolean; onLogin: () => void; onLogout: () => void }> = ({ isAuthenticated, onLogin, onLogout }) => {
    const location = useLocation();
    // Registration and ride links can store a session without going through
    // the login screen; pick it up instead of bouncing the driver to login.
    const hasStoredSession = !!localStorage.getItem('taxi_driver_token');
    useEffect(() => {
        if (!isAuthenticated && hasStoredSession) onLogin();
    }, [isAuthenticated, hasStoredSession, onLogin]);

    if (!isAuthenticated && !hasStoredSession) return <Navigate to={DRIVER_ROUTES.login} replace state={{ from: location }} />;
    if (!isAuthenticated) return null;
    return <DriverPortal onLogout={onLogout} />;
};

/**
 * Login screen for both "/" and "/driver/login". A driver who is already
 * signed in is sent to the screen they originally asked for (a ride or payment
 * link carried in location.state.from), or to the portal.
 */
const LoginRoute: React.FC<{ isAuthenticated: boolean; onLogin: () => void }> = ({ isAuthenticated, onLogin }) => {
    const location = useLocation();
    if (isAuthenticated) {
        const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
        const destination = from?.pathname && from.pathname !== DRIVER_ROUTES.login && from.pathname !== DRIVER_ROUTES.home
            ? `${from.pathname}${from.search || ''}${from.hash || ''}`
            : DRIVER_ROUTES.portal;
        return <Navigate to={destination} replace />;
    }
    return <DriverLogin onLogin={onLogin} />;
};

const DriverRouteView: React.FC<{
    isAuthenticated: boolean;
    firebaseSessionReady: boolean;
    isDarkTheme: boolean;
    onLogin: () => void;
    onLogout: () => void;
}> = ({ isAuthenticated, firebaseSessionReady, isDarkTheme, onLogin, onLogout }) => {
    const location = useLocation();
    const transitionKey = location.pathname;
    const reduceMotion = useReducedMotion();

    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div
                key={transitionKey}
                className="driver-route-view"
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}
            >
                <Suspense fallback={<LoadingSpinner isDarkTheme={isDarkTheme} />}>
                    <Routes location={location}>
                        {/* Home and /driver/login both render the login (or forward a signed-in driver) */}
                        <Route path={DRIVER_ROUTES.home} element={<LoginRoute isAuthenticated={isAuthenticated} onLogin={onLogin} />} />
                        <Route path={DRIVER_ROUTES.login} element={<LoginRoute isAuthenticated={isAuthenticated} onLogin={onLogin} />} />
                        <Route path={DRIVER_ROUTES.portalLegacy} element={<Navigate to={DRIVER_ROUTES.portal} replace />} />
                        <Route path={DRIVER_ROUTES.portal} element={
                            firebaseSessionReady
                                ? <ProtectedPortal isAuthenticated={isAuthenticated} onLogin={onLogin} onLogout={onLogout} />
                                : <TaxiLoadingScreen label={'\u05D8\u05D5\u05E2\u05DF \u05D0\u05EA \u05E4\u05D5\u05E8\u05D8\u05DC \u05D4\u05E0\u05D4\u05D2...'} theme={isDarkTheme ? 'dark' : 'light'} dir="rtl" />
                        } />
                        <Route path={DRIVER_ROUTES.register} element={<DriverRegistration />} />
                        <Route path={DRIVER_ROUTES.verifyWhatsApp} element={<DriverWhatsAppApproval />} />
                        <Route path={DRIVER_ROUTES.acceptRide} element={<AcceptRide />} />
                        <Route path={DRIVER_ROUTES.completeRide} element={<CompleteRide />} />
                        <Route path={DRIVER_ROUTES.rideDetails} element={<CompleteRide />} />
                        <Route path={DRIVER_ROUTES.payment} element={<PaymentPortal />} />
                        <Route path="*" element={<Navigate to={DRIVER_ROUTES.home} replace />} />
                    </Routes>
                </Suspense>
            </motion.div>
        </AnimatePresence>
    );
};

export const DriverApp: React.FC = () => {
    const [isDarkTheme, setIsDarkTheme] = useState(() => {
        if (typeof window === 'undefined') return false;
        return localStorage.getItem('driver-theme') !== 'light';
    });
    const [isAuthenticated, setIsAuthenticated] = useState(() => !!localStorage.getItem('taxi_driver_token'));
    const [firebaseSessionReady, setFirebaseSessionReady] = useState(() => !localStorage.getItem('taxi_driver_token'));

    useEffect(() => {
        if (!isAuthenticated) {
            setFirebaseSessionReady(true);
            return;
        }

        let cancelled = false;
        setFirebaseSessionReady(false);
        const token = localStorage.getItem('taxi_driver_token') || '';
        import('../services/firebaseSession')
            .then(({ initializeFirebaseSession }) => initializeFirebaseSession(token))
            .then(ready => {
                if (!ready) console.warn('[DriverApp] Firebase realtime session unavailable; driver actions continue through GAS.');
            })
            .catch(error => console.warn('[DriverApp] Firebase session bootstrap failed:', error))
            .finally(() => {
                if (!cancelled) setFirebaseSessionReady(true);
            });

        return () => { cancelled = true; };
    }, [isAuthenticated]);

    const handleLogin = useCallback(() => setIsAuthenticated(true), []);
    const handleLogout = useCallback(() => {
        void import('../services/firebaseSession').then(({ clearFirebaseSession }) => clearFirebaseSession());
        localStorage.removeItem('taxi_driver_token');
        localStorage.removeItem('taxi_driver_id');
        setIsAuthenticated(false);
    }, []);

    const toggleTheme = useCallback(() => setIsDarkTheme(current => !current), []);

    useEffect(() => {
        localStorage.setItem('driver-theme', isDarkTheme ? 'dark' : 'light');
        document.body.classList.toggle('driver-theme-light', !isDarkTheme);
        document.body.style.colorScheme = isDarkTheme ? 'dark' : 'light';
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDarkTheme ? '#070D18' : '#F1F5F9');
    }, [isDarkTheme]);

    return (
        <div className={`app-shell-driver relative ${isDarkTheme ? '' : 'driver-theme-light'}`} dir="rtl">
            {/* The theme switch is rendered by the login screen and the profile tab
                (not as a floating pill, which covered ride and payment screens). */}
            <DriverThemeProvider isDark={isDarkTheme} toggle={toggleTheme}>
                <ErrorBoundary>
                    <HashRouter>
                        <DriverRouteView
                            isAuthenticated={isAuthenticated}
                            firebaseSessionReady={firebaseSessionReady}
                            isDarkTheme={isDarkTheme}
                            onLogin={handleLogin}
                            onLogout={handleLogout}
                        />
                    </HashRouter>
                </ErrorBoundary>
            </DriverThemeProvider>
        </div>
    );
};
