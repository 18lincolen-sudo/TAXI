import React, { useState, useEffect, lazy, Suspense, useCallback } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { DRIVER_ROUTES } from '../config/routes';
import { TaxiLoadingScreen } from '../components/TaxiLoadingScreen';
import { DriverThemeToggle } from '../components/DriverThemeToggle';

// Lazy-loaded pages
const DriverLogin = lazy(() => import('../pages/DriverLogin').then(m => ({ default: m.DriverLogin })));
const DriverPortal = lazy(() => import('../pages/DriverPortal').then(m => ({ default: m.DriverPortal })));
const DriverRegistration = lazy(() => import('../pages/DriverRegistration').then(m => ({ default: m.DriverRegistration })));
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
const ProtectedPortal: React.FC<{ isAuthenticated: boolean; onLogout: () => void }> = ({ isAuthenticated, onLogout }) => {
    const location = useLocation();
    if (!isAuthenticated) return <Navigate to={DRIVER_ROUTES.home} replace state={{ from: location }} />;
    return <DriverPortal onLogout={onLogout} />;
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
                        {/* Home is login (or redirect to portal if authenticated) */}
                        <Route
                            path={DRIVER_ROUTES.home}
                            element={
                                isAuthenticated
                                    ? <Navigate to={DRIVER_ROUTES.portal} replace />
                                    : <DriverLogin onLogin={onLogin} />
                            }
                        />
                        <Route path={DRIVER_ROUTES.portalLegacy} element={<Navigate to={DRIVER_ROUTES.portal} replace />} />
                        <Route path={DRIVER_ROUTES.portal} element={
                            firebaseSessionReady
                                ? <ProtectedPortal isAuthenticated={isAuthenticated} onLogout={onLogout} />
                                : <TaxiLoadingScreen label={'\u05D8\u05D5\u05E2\u05DF \u05D0\u05EA \u05E4\u05D5\u05E8\u05D8\u05DC \u05D4\u05E0\u05D4\u05D2...'} theme={isDarkTheme ? 'dark' : 'light'} dir="rtl" />
                        } />
                        <Route path={DRIVER_ROUTES.register} element={<DriverRegistration />} />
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
        return localStorage.getItem('driver-theme-v2') === 'dark';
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

    useEffect(() => {
        localStorage.setItem('driver-theme-v2', isDarkTheme ? 'dark' : 'light');
        document.body.classList.toggle('driver-theme-light', !isDarkTheme);
        document.body.style.colorScheme = isDarkTheme ? 'dark' : 'light';
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDarkTheme ? '#070D18' : '#F1F5F9');
    }, [isDarkTheme]);

    return (
        <div className={`app-shell-driver relative ${isDarkTheme ? '' : 'driver-theme-light'}`} dir="rtl">
            <DriverThemeToggle isDark={isDarkTheme} onToggle={() => setIsDarkTheme(current => !current)} />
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
        </div>
    );
};
